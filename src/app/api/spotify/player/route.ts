import { json } from "@/lib/api";
import { isConnected, spotify, spotifyConfigured, type NowPlaying } from "@/lib/spotify";

type Player = {
  is_playing: boolean;
  progress_ms: number | null;
  device?: { id: string | null; name: string; type: string };
  currently_playing_type?: string;
  item?: {
    name: string;
    duration_ms: number;
    external_urls?: { spotify?: string };
    artists?: Array<{ name: string }>;
    album?: { name: string; images?: Array<{ url: string; width: number }> };
    show?: { name: string; images?: Array<{ url: string; width: number }> };
  } | null;
};

/** What's playing on the account's active device. */
export async function GET() {
  const base: NowPlaying = { connected: false, configured: spotifyConfigured(), playing: false, track: null, progressMs: 0, device: null, fetchedAt: Date.now() };
  if (!base.configured || !(await isConnected())) return json(base);
  try {
    const { status, data } = await spotify<Player>("/me/player?additional_types=episode");
    if (status === 401) return json({ ...base, connected: false });
    if (!data) return json({ ...base, connected: true });
    const item = data.item;
    const images = item?.album?.images ?? item?.show?.images ?? [];
    // Pick a small-ish image (~300px) to keep the iPad light.
    const image = [...images].sort((a, b) => Math.abs(a.width - 300) - Math.abs(b.width - 300))[0]?.url ?? null;
    return json({
      ...base,
      connected: true,
      playing: data.is_playing,
      progressMs: data.progress_ms ?? 0,
      device: data.device ? { id: data.device.id, name: data.device.name, type: data.device.type } : null,
      track: item
        ? {
            name: item.name,
            artists: item.artists?.map((a) => a.name).join(", ") ?? item.show?.name ?? "",
            album: item.album?.name ?? item.show?.name ?? "",
            image,
            durationMs: item.duration_ms,
            url: item.external_urls?.spotify ?? null,
          }
        : null,
    } satisfies NowPlaying);
  } catch (e) {
    return json({ ...base, connected: true, error: (e as Error).message });
  }
}
