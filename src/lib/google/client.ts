import "server-only";
import { eq } from "drizzle-orm";
import { getDb, kvGet, kvSet, schema } from "../db";

/**
 * Google sign-in and Calendar API calls. Needs GOOGLE_CLIENT_ID and
 * GOOGLE_CLIENT_SECRET (see docs/setup.md). Tokens are kept in the kv table
 * under "google:tokens" and refreshed automatically.
 */
export const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
];
const KEY = "google:tokens";

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number; expired?: boolean };

/** Google ended the sign-in; only the user can fix it by connecting again. */
export class SignInExpired extends Error {
  constructor() {
    super("Google sign-in has expired. Connect again in Settings.");
  }
}

export class GoogleError extends Error {
  constructor(
    public status: number,
    public reason: string,
    message: string,
  ) {
    super(message);
  }
  /** Trying again later can work: outages and rate limits, not refusals. */
  get temporary() {
    return this.status >= 500 || this.status === 429 || /rateLimit|quota/i.test(this.reason);
  }
  get gone() {
    return this.status === 404 || this.status === 410;
  }
}

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export function redirectUri(request: Request) {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  return `${proto}://${host}/api/google/callback`;
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleError(res.status, data.error ?? "", data.error_description || data.error || `Google token error ${res.status}`);
  return data as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
}

export async function exchangeCode(code: string, redirect: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirect });
  // Google lets people untick single permissions on the consent page.
  const granted = t.scope?.split(" ") ?? [];
  if (!t.refresh_token || SCOPES.some((s) => !granted.includes(s))) throw new Error("Google didn't grant calendar access");
  await kvSet<Tokens>(KEY, { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: Date.now() + t.expires_in * 1000 });
}

export async function disconnect() {
  const db = await getDb();
  await db.delete(schema.kv).where(eq(schema.kv.key, KEY));
}

export async function connection(): Promise<"connected" | "expired" | "none"> {
  const tokens = await kvGet<Tokens>(KEY);
  return !tokens ? "none" : tokens.expired ? "expired" : "connected";
}

async function accessToken(): Promise<string> {
  const tokens = await kvGet<Tokens>(KEY);
  if (!tokens || tokens.expired) throw new SignInExpired();
  if (tokens.expiresAt - 60_000 > Date.now()) return tokens.accessToken;
  try {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refreshToken });
    await kvSet<Tokens>(KEY, { accessToken: t.access_token, refreshToken: t.refresh_token ?? tokens.refreshToken, expiresAt: Date.now() + t.expires_in * 1000 });
    return t.access_token;
  } catch (e) {
    if (e instanceof GoogleError && e.reason === "invalid_grant") {
      await kvSet<Tokens>(KEY, { ...tokens, expired: true });
      throw new SignInExpired();
    }
    throw e;
  }
}

/** Call the Calendar API. Throws GoogleError for anything but success. */
export async function google<T>(path: string, init?: { method?: string; query?: Record<string, string>; body?: unknown }): Promise<T> {
  const url = new URL(`https://www.googleapis.com/calendar/v3${path}`);
  for (const [k, v] of Object.entries(init?.query ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new GoogleError(res.status, data.error?.errors?.[0]?.reason ?? "", data.error?.message ?? `Google Calendar error ${res.status}`);
  }
  return data as T;
}
