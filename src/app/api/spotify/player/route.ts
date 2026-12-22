import { json } from "@/lib/api";
import { isConnected, smallImage, spotify, spotifyConfigured, type NowPlaying, type SpotifyItem } from "@/lib/spotify";

type Player = {
  is_playing: boolean;
  progress_ms: number | null;
  shuffle_state?: boolean;
  repeat_state?: NowPlaying["repeat"];
  device?: { id: string | null; name: string; type: string; volume_percent: number | null; supports_volume?: boolean };
  item?: SpotifyItem | null;
};

/** What's playing on the account's active device. */
export async function GET() {
  const base: NowPlaying = { connected: false, configured: spotifyConfigured(), playing: false, track: null, progressMs: 0, device: null, shuffle: false, repeat: "off", fetchedAt: Date.now() };
  if (!base.configured || !(await isConnected())) return json(base);
  try {
    const { status, data } = await spotify<Player>("/me/player?additional_types=episode");
    if (status === 401) return json({ ...base, connected: false });
    if (!data) return json({ ...base, connected: true });
    const item = data.item;
    const images = item?.album?.images ?? item?.show?.images;
    return json({
      ...base,
      connected: true,
      playing: data.is_playing,
      shuffle: !!data.shuffle_state,
      repeat: data.repeat_state ?? "off",
      progressMs: data.progress_ms ?? 0,
      device: data.device ? { id: data.device.id, name: data.device.name, type: data.device.type, volume: data.device.supports_volume === false ? null : data.device.volume_percent } : null,
      track: item
        ? {
            name: item.name,
            artists: item.artists?.map((a) => a.name).join(", ") ?? item.show?.name ?? "",
            album: item.album?.name ?? item.show?.name ?? "",
            image: smallImage(images, 300),
            imageLarge: smallImage(images, 640),
            durationMs: item.duration_ms,
            url: item.external_urls?.spotify ?? null,
          }
        : null,
    } satisfies NowPlaying);
  } catch (e) {
    return json({ ...base, connected: true, error: (e as Error).message });
  }
}
