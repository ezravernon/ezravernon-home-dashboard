import { and, asc, desc, eq } from "drizzle-orm";
import { bad, body, json } from "@/lib/api";
import { getDb, schema } from "@/lib/db";

/** GET /api/goals?profile=<id> -> { open, done }. Open goals are in priority order. */
export async function GET(request: Request) {
  const profileId = new URL(request.url).searchParams.get("profile");
  if (!profileId) return bad("Profile is required");
  const { goals } = schema;
  const db = await getDb();
  const open = await db
    .select()
    .from(goals)
    .where(and(eq(goals.profileId, profileId), eq(goals.done, false)))
    .orderBy(asc(goals.sort), asc(goals.createdAt));
  const done = await db
    .select()
    .from(goals)
    .where(and(eq(goals.profileId, profileId), eq(goals.done, true)))
    .orderBy(desc(goals.doneAt))
    .limit(20);
  return json({ open, done });
}

export async function POST(request: Request) {
  const input = await body<{ text?: string; profileId?: string }>(request);
  const text = input.text?.trim();
  if (!text || !input.profileId) return bad("Text and profile are required");
  const db = await getDb();
  const [row] = await db
    .insert(schema.goals)
    .values({ text: text.slice(0, 200), profileId: input.profileId, sort: Math.floor(Date.now() / 1000) })
    .returning();
  return json(row, 201);
}

/** PUT { profileId, ids } – save a new priority order. */
export async function PUT(request: Request) {
  const input = await body<{ profileId?: string; ids?: string[] }>(request);
  if (!input.profileId || !Array.isArray(input.ids)) return bad("Profile and ids are required");
  const { goals } = schema;
  const db = await getDb();
  for (const [sort, id] of input.ids.entries()) {
    await db.update(goals).set({ sort }).where(and(eq(goals.id, id), eq(goals.profileId, input.profileId)));
  }
  return json({ ok: true });
}
