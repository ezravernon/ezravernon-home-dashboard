import { json } from "@/lib/api";
import { syncNow } from "@/lib/google/sync";

// The first sync reads whole calendars.
export const maxDuration = 300;

/** POST [?now=1] – run a sync round. Without `now`, skipped if one ran in the last minute (several screens can be open). */
export async function POST(request: Request) {
  const now = new URL(request.url).searchParams.has("now");
  const result = await syncNow({ minAgeMs: now ? 0 : 60_000 });
  return json(result ?? { changed: false });
}
