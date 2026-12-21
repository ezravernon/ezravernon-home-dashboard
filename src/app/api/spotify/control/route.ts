import { bad, body, json } from "@/lib/api";
import { spotify } from "@/lib/spotify";

const ACTIONS = {
  play: { method: "PUT", path: "/me/player/play" },
  pause: { method: "PUT", path: "/me/player/pause" },
  next: { method: "POST", path: "/me/player/next" },
  previous: { method: "POST", path: "/me/player/previous" },
} as const;

/** POST { action: "play" | "pause" | "next" | "previous", deviceId? } – controls the active device. */
export async function POST(request: Request) {
  const { action, deviceId } = await body<{ action?: keyof typeof ACTIONS; deviceId?: string }>(request);
  const a = action && ACTIONS[action];
  if (!a) return bad("Unknown action");
  const q = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : "";
  const { status, data } = await spotify<{ error?: { message?: string; reason?: string } }>(`${a.path}${q}`, { method: a.method });
  if (status >= 400) {
    const reason = data?.error?.reason === "NO_ACTIVE_DEVICE" || status === 404 ? "Start Spotify on a speaker, phone or computer first." : data?.error?.message ?? "Spotify didn't accept that.";
    return bad(status === 401 ? "Reconnect Spotify in Settings." : reason, 400);
  }
  return json({ ok: true });
}
