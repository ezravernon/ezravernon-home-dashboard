import { and, asc, eq, gt, isNull, or } from "drizzle-orm";
import { bad, body, json } from "@/lib/api";
import { getDb, schema } from "@/lib/db";

/**
 * GET /api/todos?profile=<id> -> { household, personal }
 * Done items stay visible (ticked) for 12 hours, then drop off the list.
 */
export async function GET(request: Request) {
  const profileId = new URL(request.url).searchParams.get("profile");
  const db = await getDb();
  const recent = new Date(Date.now() - 12 * 3600_000);
  const visible = or(eq(schema.todos.done, false), gt(schema.todos.doneAt, recent));
  const order = [asc(schema.todos.done), asc(schema.todos.sort), asc(schema.todos.createdAt)];
  const household = await db.select().from(schema.todos).where(and(isNull(schema.todos.profileId), visible)).orderBy(...order);
  const personal = profileId
    ? await db.select().from(schema.todos).where(and(eq(schema.todos.profileId, profileId), visible)).orderBy(...order)
    : [];
  return json({ household, personal });
}

export async function POST(request: Request) {
  const input = await body<{ text?: string; profileId?: string | null }>(request);
  const text = input.text?.trim();
  if (!text) return bad("Text is required");
  const db = await getDb();
  const [row] = await db
    .insert(schema.todos)
    .values({ text: text.slice(0, 500), profileId: input.profileId || null, sort: Math.floor(Date.now() / 1000) })
    .returning();
  return json(row, 201);
}
