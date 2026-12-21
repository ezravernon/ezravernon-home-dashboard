import { asc } from "drizzle-orm";
import { bad, body, json } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { defaultLayout } from "@/widgets/catalog";
import { setOwner } from "./shared";
import { ensureHouseholdCalendar as ensureHousehold } from "@/lib/calendar-server";

export async function GET() {
  const db = await getDb();
  const rows = await db.select().from(schema.profiles).orderBy(asc(schema.profiles.sort), asc(schema.profiles.createdAt));
  return json(rows);
}

export async function POST(request: Request) {
  const input = await body<{ name?: string; color?: string; emoji?: string; isOwner?: boolean }>(request);
  const name = input.name?.trim();
  if (!name) return bad("Name is required");
  const db = await getDb();
  await ensureHousehold();
  const color = input.color || "#19c3f0";
  const [profile] = await db
    .insert(schema.profiles)
    .values({ name, color, emoji: input.emoji || null, layout: defaultLayout(), sort: Date.now() % 1e9 })
    .returning();
  await db.insert(schema.calendars).values({ name, color, profileId: profile.id, kind: "personal" });
  if (input.isOwner) await setOwner(profile.id);
  return json({ ...profile, isOwner: !!input.isOwner }, 201);
}
