import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { getDb, kvGet, kvSet, schema } from "./db";
import { todayWall, addDays } from "./time";
import {
  parseDailyHealth,
  parseRecovery,
  parseSchedule,
  parseSleep,
  parseSleepHrv,
  parseTrainingLoad,
  parseWorkouts,
  type FitnessSummary,
} from "./coros-parse";

/**
 * COROS fitness data through COROS's official MCP server (the same one the
 * Claude COROS connector uses). It's a standard MCP + OAuth 2.1 server, so no
 * developer application is needed:
 *   1. the dashboard registers itself as an OAuth client (dynamic client registration),
 *   2. the owner signs in to COROS once (Settings → Fitness),
 *   3. the server calls the MCP tools with the stored token and parses their text.
 * Tokens live in kv "coros:tokens"; the summary is cached in kv "coros:summary".
 */
export const MCP_URL = process.env.COROS_MCP_URL ?? "https://mcpus.coros.com/mcp";
const SCOPE = "openid mcp.tools offline_access";
const TOKENS = "coros:tokens";
const SUMMARY = "coros:summary";
const CACHE_MS = 20 * 60_000;

type AuthServer = { authorization_endpoint: string; token_endpoint: string; registration_endpoint?: string };
type Tokens = { accessToken: string; refreshToken?: string; expiresAt: number; clientId: string; tokenEndpoint: string };

const b64url = (buf: Buffer) => buf.toString("base64url");

export function redirectUri(request: Request) {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  return `${proto}://${host}/api/coros/callback`;
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.error || `COROS ${res.status}`);
  return data as T;
}

/** OAuth server for the MCP URL, from its published metadata. */
async function authServer(): Promise<AuthServer> {
  const origin = new URL(MCP_URL).origin;
  try {
    const resource = await getJson<{ authorization_servers?: string[] }>(
      `${origin}/.well-known/oauth-protected-resource${new URL(MCP_URL).pathname}`,
    );
    const issuer = resource.authorization_servers?.[0] ?? origin;
    return await getJson<AuthServer>(`${issuer.replace(/\/$/, "")}/.well-known/oauth-authorization-server`);
  } catch {
    return {
      authorization_endpoint: `${origin}/oauth2/authorize`,
      token_endpoint: `${origin}/oauth2/token`,
      registration_endpoint: `${origin}/connect/register`,
    };
  }
}

/** One registered client per redirect URI (preview and production URLs differ). */
async function clientId(server: AuthServer, redirect: string) {
  const key = `coros:client:${redirect}`;
  const saved = await kvGet<{ clientId: string }>(key);
  if (saved) return saved.clientId;
  if (!server.registration_endpoint) throw new Error("COROS doesn't offer client registration");
  const reg = await getJson<{ client_id: string }>(server.registration_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Home Dashboard",
      redirect_uris: [redirect],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    }),
  });
  await kvSet(key, { clientId: reg.client_id });
  return reg.client_id;
}

/** Builds the COROS sign-in URL; the PKCE verifier and state go in a cookie. */
export async function startLogin(redirect: string) {
  const server = await authServer();
  const id = await clientId(server, redirect);
  const verifier = b64url(randomBytes(32));
  const state = b64url(randomBytes(16));
  const url = new URL(server.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: id,
    redirect_uri: redirect,
    scope: SCOPE,
    state,
    code_challenge: b64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    resource: MCP_URL,
  }).toString();
  return { url: url.toString(), cookie: `${state}.${verifier}` };
}

async function tokenRequest(endpoint: string, params: Record<string, string>) {
  return getJson<{ access_token: string; refresh_token?: string; expires_in?: number }>(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(params),
  });
}

const save = (t: Awaited<ReturnType<typeof tokenRequest>>, clientId: string, tokenEndpoint: string, oldRefresh?: string) =>
  kvSet<Tokens>(TOKENS, {
    accessToken: t.access_token,
    refreshToken: t.refresh_token ?? oldRefresh,
    expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000,
    clientId,
    tokenEndpoint,
  });

export async function finishLogin(code: string, cookie: string, state: string, redirect: string) {
  const [expected, verifier] = cookie.split(".");
  if (!expected || expected !== state || !verifier) throw new Error("state mismatch");
  const server = await authServer();
  const id = await clientId(server, redirect);
  const t = await tokenRequest(server.token_endpoint, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirect,
    client_id: id,
    code_verifier: verifier,
    resource: MCP_URL,
  });
  await save(t, id, server.token_endpoint);
  await clearSummary();
}

async function clearSummary() {
  const db = await getDb();
  await db.delete(schema.kv).where(eq(schema.kv.key, SUMMARY));
}

export async function disconnect() {
  const db = await getDb();
  await db.delete(schema.kv).where(like(schema.kv.key, "coros:%"));
}

export const isConnected = async () => !!(await kvGet<Tokens>(TOKENS));

async function accessToken(force = false): Promise<string | null> {
  const t = await kvGet<Tokens>(TOKENS);
  if (!t) return null;
  if (!force && t.expiresAt - 60_000 > Date.now()) return t.accessToken;
  if (!t.refreshToken) return null;
  const next = await tokenRequest(t.tokenEndpoint, {
    grant_type: "refresh_token",
    refresh_token: t.refreshToken,
    client_id: t.clientId,
    resource: MCP_URL,
  });
  await save(next, t.clientId, t.tokenEndpoint, t.refreshToken);
  return next.access_token;
}

class AuthError extends Error {}

/* ---------- Minimal MCP client (streamable HTTP, JSON-RPC 2.0) ---------- */

type RpcResult = { result?: { content?: Array<{ type: string; text?: string }>; isError?: boolean }; error?: { message: string } };

class McpSession {
  private sessionId: string | null = null;
  private nextId = 1;
  constructor(private token: string) {}

  private async post(message: object): Promise<RpcResult | null> {
    const res = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
        ...(this.sessionId ? { "Mcp-Session-Id": this.sessionId } : {}),
      },
      body: JSON.stringify(message),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 401 || res.status === 403) throw new AuthError("COROS sign-in expired");
    this.sessionId = res.headers.get("mcp-session-id") ?? this.sessionId;
    if (res.status === 202 || res.status === 204) return null;
    const text = await res.text();
    if (!res.ok) throw new Error(`COROS ${res.status}`);
    if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) {
      // Take the last JSON-RPC response carried in the event stream.
      const events = text
        .split(/\n\n+/)
        .map((e) => e.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n"))
        .filter(Boolean)
        .map((d) => { try { return JSON.parse(d); } catch { return null; } })
        .filter((d) => d && ("result" in d || "error" in d));
      return events.at(-1) ?? null;
    }
    return JSON.parse(text);
  }

  async open() {
    const init = await this.post({
      jsonrpc: "2.0",
      id: this.nextId++,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "home-dashboard", version: "1.0" } },
    });
    if (init?.error) throw new Error(init.error.message);
    await this.post({ jsonrpc: "2.0", method: "notifications/initialized" });
  }

  async call(name: string, args: Record<string, unknown> = {}): Promise<string> {
    const r = await this.post({ jsonrpc: "2.0", id: this.nextId++, method: "tools/call", params: { name, arguments: args } });
    if (r?.error) throw new Error(r.error.message);
    const text = r?.result?.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n") ?? "";
    if (r?.result?.isError) throw new Error(text || `${name} failed`);
    // Some servers wrap the text in a JSON string.
    try {
      const parsed = JSON.parse(text);
      return typeof parsed === "string" ? parsed : text;
    } catch {
      return text;
    }
  }
}

const ymd = (wallDate: string) => wallDate.replaceAll("-", "");

async function fetchSummary(token: string): Promise<FitnessSummary> {
  const mcp = new McpSession(token);
  await mcp.open();
  const today = todayWall().slice(0, 10);
  const settle = async <T>(p: Promise<string>, parse: (t: string) => T) => {
    try {
      return parse(await p);
    } catch (e) {
      if (e instanceof AuthError) throw e;
      return undefined;
    }
  };
  const [health, sleep, hrv, recovery, load, workouts, planned] = await Promise.all([
    settle(mcp.call("queryDailyHealthData", { days: 2 }), parseDailyHealth),
    settle(mcp.call("querySleepOverview", { days: 3 }), parseSleep),
    settle(mcp.call("querySleepHrv", { days: 3 }), parseSleepHrv),
    settle(mcp.call("queryEvoLab", { section: "recovery" }), parseRecovery),
    settle(mcp.call("queryEvoLab", { section: "trainingLoad", days: 2 }), parseTrainingLoad),
    settle(mcp.call("querySportRecords", { limit: 5, startDate: ymd(addDays(today, -14)), endDate: ymd(today) }), parseWorkouts),
    settle(mcp.call("queryTrainingSchedule", { startDate: ymd(today), endDate: ymd(addDays(today, 6)) }), parseSchedule),
  ]);
  return {
    connected: true,
    updatedAt: Date.now(),
    restingHr: health?.restingHr,
    hrvBaseline: health?.hrvBaseline,
    day: health?.day,
    sleep,
    hrv,
    recovery,
    load,
    workouts: workouts ?? [],
    planned: planned ?? [],
  };
}

/** Cached summary for the widget. Falls back to the last good one on errors. */
export async function getSummary(fresh = false): Promise<FitnessSummary> {
  const cached = await kvGet<FitnessSummary>(SUMMARY);
  if (!(await isConnected())) return { connected: false, workouts: [], planned: [] };
  if (!fresh && cached?.updatedAt && Date.now() - cached.updatedAt < CACHE_MS) return cached;
  try {
    let token = await accessToken();
    if (!token) throw new AuthError("COROS sign-in expired");
    let summary: FitnessSummary;
    try {
      summary = await fetchSummary(token);
    } catch (e) {
      if (!(e instanceof AuthError)) throw e;
      token = await accessToken(true); // access token rejected early: refresh once and retry
      if (!token) throw e;
      summary = await fetchSummary(token);
    }
    await kvSet(SUMMARY, summary);
    return summary;
  } catch (e) {
    const message = e instanceof AuthError ? "Reconnect COROS in Settings." : (e as Error).message;
    return cached ? { ...cached, error: message } : { connected: true, error: message, workouts: [], planned: [] };
  }
}
