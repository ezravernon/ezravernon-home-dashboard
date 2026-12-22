import { bad, body, json } from "@/lib/api";
import { normalizeHex } from "@/lib/color";
import { getDb, schema } from "@/lib/db";
import { listCalendars } from "@/lib/calendar-server";

export async function GET() {
  return json(await listCalendars());
}

export async function POST(request: Request) {
  const input = await body<{ name?: string; color?: string; profileId?: string | null }>(request);
  if (!input.name?.trim()) return bad("Name is required");
  const color = normalizeHex(input.color ?? "#5b8cff");
  if (!color) return bad("Colours look like #5b8cff");
  const db = await getDb();
  const [cal] = await db
    .insert(schema.calendars)
    .values({ name: input.name.trim(), color, profileId: input.profileId || null, kind: "other" })
    .returning();
  return json(cal, 201);
}
