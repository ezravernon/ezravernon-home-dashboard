import "server-only";
import { kvGet, kvSet, getDb, schema } from "./db";
import { eq } from "drizzle-orm";

/**
 * Spotify Web API (one household Premium account). Needs SPOTIFY_CLIENT_ID and
 * SPOTIFY_CLIENT_SECRET from an app at developer.spotify.com. Tokens are kept
 * in the kv table under "spotify:tokens" and refreshed automatically.
 */
export const SCOPES = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "user-read-recently-played",
  "playlist-read-private",
  "playlist-read-collaborative",
];
const KEY = "spotify:tokens";

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number };

export const spotifyConfigured = () => !!(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);

export function redirectUri(request: Request) {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  return `${proto}://${host}/api/spotify/callback`;
}

function basicAuth() {
  return "Basic " + Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString("base64");
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: basicAuth(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.error || `Spotify token error ${res.status}`);
  return data as { access_token: string; refresh_token?: string; expires_in: number };
}

export async function exchangeCode(code: string, redirect: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirect });
  await kvSet<Tokens>(KEY, { accessToken: t.access_token, refreshToken: t.refresh_token!, expiresAt: Date.now() + t.expires_in * 1000 });
}

export async function disconnect() {
  const db = await getDb();
  await db.delete(schema.kv).where(eq(schema.kv.key, KEY));
}

export async function isConnected() {
  return !!(await kvGet<Tokens>(KEY));
}

async function accessToken(): Promise<string | null> {
  const tokens = await kvGet<Tokens>(KEY);
  if (!tokens) return null;
  if (tokens.expiresAt - 60_000 > Date.now()) return tokens.accessToken;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refreshToken });
  const next = { accessToken: t.access_token, refreshToken: t.refresh_token ?? tokens.refreshToken, expiresAt: Date.now() + t.expires_in * 1000 };
  await kvSet(KEY, next);
  return next.accessToken;
}

/** Call the Web API. Returns null for 204 No Content. */
export async function spotify<T>(path: string, init?: RequestInit): Promise<{ status: number; data: T | null }> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 204 || res.status === 202) return { status: res.status, data: null };
  const data = (await res.json().catch(() => null)) as T | null;
  return { status: res.status, data };
}

export type NowPlaying = {
  connected: boolean;
  configured: boolean;
  playing: boolean;
  track: { name: string; artists: string; album: string; image: string | null; imageLarge: string | null; durationMs: number; url: string | null } | null;
  progressMs: number;
  device: { id: string | null; name: string; type: string; volume: number | null } | null;
  shuffle: boolean;
  repeat: "off" | "context" | "track";
  fetchedAt: number;
};

/** A track or podcast episode as the Web API returns it (only the parts used here). */
export type SpotifyItem = {
  uri: string;
  name: string;
  duration_ms: number;
  external_urls?: { spotify?: string };
  artists?: Array<{ name: string }>;
  album?: { name: string; images?: Array<{ url: string; width: number | null }> };
  show?: { name: string; images?: Array<{ url: string; width: number | null }> };
};

/** One row or cover on the Spotify page. */
export type SpotifyTile = { uri: string; name: string; detail: string; image: string | null };
export type SpotifyLibrary = {
  queue: SpotifyTile[];
  devices: Array<{ id: string; name: string; type: string; active: boolean }>;
  playlists: SpotifyTile[];
  recent: SpotifyTile[];
  needsReconnect: boolean;
};

/** The cover closest to `width` pixels, to keep the iPad light. */
export function smallImage(images: Array<{ url: string; width: number | null }> | null | undefined, width: number) {
  const off = (w: number | null) => Math.abs((w ?? 640) - width);
  return [...(images ?? [])].sort((a, b) => off(a.width) - off(b.width))[0]?.url ?? null;
}
