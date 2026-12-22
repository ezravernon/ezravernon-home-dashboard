import { json } from "@/lib/api";
import { smallImage, spotify, type SpotifyItem, type SpotifyLibrary, type SpotifyTile } from "@/lib/spotify";

type Images = Array<{ url: string; width: number | null }> | null;
type Playlist = { uri: string; name: string; images?: Images; owner?: { display_name?: string | null } } | null;

const toTile = (item: SpotifyItem): SpotifyTile => ({
  uri: item.uri,
  name: item.name,
  detail: item.artists?.map((a) => a.name).join(", ") ?? item.show?.name ?? "",
  image: smallImage(item.album?.images ?? item.show?.images, 100),
});

/**
 * Everything on the Spotify page besides the player: up next, speakers,
 * playlists and recently played. Playlists and recents need permissions that
 * older sign-ins didn't ask for; `needsReconnect` tells the page to say so.
 */
export async function GET() {
  const empty = { status: 0, data: null };
  const [queue, devices, playlists, recent] = await Promise.all([
    spotify<{ queue?: SpotifyItem[] }>("/me/player/queue").catch(() => empty),
    spotify<{ devices?: Array<{ id: string | null; name: string; type: string; is_active: boolean; is_restricted: boolean }> }>("/me/player/devices").catch(() => empty),
    spotify<{ items?: Playlist[] }>("/me/playlists?limit=30").catch(() => empty),
    spotify<{ items?: Array<{ track: SpotifyItem }> }>("/me/player/recently-played?limit=30").catch(() => empty),
  ]);
  const seen = new Set<string>();
  return json({
    queue: (queue.data?.queue ?? []).slice(0, 12).map(toTile),
    devices: (devices.data?.devices ?? []).flatMap((d) => (d.id && !d.is_restricted ? [{ id: d.id, name: d.name, type: d.type, active: d.is_active }] : [])),
    playlists: (playlists.data?.items ?? []).flatMap((p) => (p ? [{ uri: p.uri, name: p.name, detail: p.owner?.display_name ?? "", image: smallImage(p.images, 300) }] : [])),
    recent: (recent.data?.items ?? [])
      .map((i) => toTile(i.track))
      .filter((t) => !seen.has(t.uri) && seen.add(t.uri))
      .slice(0, 12),
    needsReconnect: playlists.status === 403 || recent.status === 403,
  } satisfies SpotifyLibrary);
}
