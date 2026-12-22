import { bad, body, json } from "@/lib/api";
import { spotify } from "@/lib/spotify";

type Input = {
  action?: string;
  deviceId?: string;
  /** seek: position in ms. volume: 0-100. skip: how many songs to jump ahead. */
  value?: number;
  /** shuffle on/off */
  on?: boolean;
  /** repeat */
  mode?: string;
  /** play: a playlist or album to start */
  uri?: string;
  /** play: songs to play in this order */
  uris?: string[];
};
type Call = { method: "PUT" | "POST"; path: string; query?: Record<string, string>; body?: unknown };

const URI = /^spotify:(track|episode|album|playlist|artist|show):[A-Za-z0-9]+$/;

function toCall({ action, value, on, mode, uri, uris, deviceId }: Input): Call | null {
  const n = Number.isFinite(value) ? Math.max(0, Math.round(value!)) : null;
  switch (action) {
    case "play":
      if (uris) return Array.isArray(uris) && uris.every((u) => URI.test(u)) ? { method: "PUT", path: "/me/player/play", body: { uris: uris.slice(0, 50) } } : null;
      if (!uri) return { method: "PUT", path: "/me/player/play" };
      return URI.test(uri) ? { method: "PUT", path: "/me/player/play", body: { context_uri: uri } } : null;
    case "pause":
      return { method: "PUT", path: "/me/player/pause" };
    case "skip":
    case "next":
      return { method: "POST", path: "/me/player/next" };
    case "previous":
      return { method: "POST", path: "/me/player/previous" };
    case "seek":
      return n === null ? null : { method: "PUT", path: "/me/player/seek", query: { position_ms: String(n) } };
    case "volume":
      return n === null ? null : { method: "PUT", path: "/me/player/volume", query: { volume_percent: String(Math.min(100, n)) } };
    case "shuffle":
      return { method: "PUT", path: "/me/player/shuffle", query: { state: String(!!on) } };
    case "repeat":
      return mode === "off" || mode === "context" || mode === "track" ? { method: "PUT", path: "/me/player/repeat", query: { state: mode } } : null;
    case "transfer":
      return deviceId ? { method: "PUT", path: "/me/player", body: { device_ids: [deviceId] } } : null;
    default:
      return null;
  }
}

/** POST { action, deviceId?, … } – controls the given (or active) device. */
export async function POST(request: Request) {
  const input = await body<Input>(request);
  const call = toCall(input);
  if (!call) return bad("Unknown action");
  const query = new URLSearchParams(call.query);
  if (input.deviceId && input.action !== "transfer") query.set("device_id", input.deviceId);
  const send = () =>
    spotify<{ error?: { message?: string; reason?: string } }>(`${call.path}${query.size ? `?${query}` : ""}`, {
      method: call.method,
      body: call.body ? JSON.stringify(call.body) : undefined,
    });
  let { status, data } = await send();
  // Spotify can't jump to a place in the queue, so step through it. This keeps the rest of the queue.
  const extra = input.action === "skip" ? Math.min(12, Math.round(Number(input.value) || 1)) - 1 : 0;
  for (let i = 0; i < extra && status < 400; i++) ({ status, data } = await send());
  if (status >= 400) {
    const reason = data?.error?.reason === "NO_ACTIVE_DEVICE" || status === 404 ? "Start Spotify on a speaker, phone or computer first." : data?.error?.message ?? "Spotify didn't accept that.";
    return bad(status === 401 ? "Reconnect Spotify in Settings." : reason, 400);
  }
  return json({ ok: true });
}
