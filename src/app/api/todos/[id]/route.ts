import { eq } from "drizzle-orm";
import { bad, body, json, type RouteCtx } from "@/lib/api";
import { getDb, schema } from "@/lib/db";

export async function PATCH(request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const input = await body<{ text?: string; done?: boolean; profileId?: string | null }>(request);
  const changes: Partial<typeof schema.todos.$inferInsert> = {};
  if (input.text !== undefined) {
    if (!input.text.trim()) return bad("Text is required");
    changes.text = input.text.trim().slice(0, 500);
  }
  if (input.done !== undefined) {
    changes.done = input.done;
    changes.doneAt = input.done ? new Date() : null;
  }
  if (input.profileId !== undefined) changes.profileId = input.profileId;
  const db = await getDb();
  const [row] = await db.update(schema.todos).set(changes).where(eq(schema.todos.id, id)).returning();
  return row ? json(row) : bad("Not found", 404);
}

export async function DELETE(_request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const db = await getDb();
  await db.delete(schema.todos).where(eq(schema.todos.id, id));
  return json({ ok: true });
}
