import { json } from "@/lib/api";
import { getSummary } from "@/lib/coros";

/** Fitness summary for the owner's widget. Cached ~20 min; ?fresh=1 refetches. */
export async function GET(request: Request) {
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  return json(await getSummary(fresh));
}
