import { bad, body, json } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { listCalendars } from "@/lib/calendar-server";

export async function GET() {
  return json(await listCalendars());
}

export async function POST(request: Request) {
  const input = await body<{ name?: string; color?: string; profileId?: string | null }>(request);
  if (!input.name?.trim()) return bad("Name is required");
  const db = await getDb();
  const [cal] = await db
    .insert(schema.calendars)
    .values({ name: input.name.trim(), color: input.color || "#5b8cff", profileId: input.profileId || null, kind: "other" })
    .returning();
  return json(cal, 201);
}
