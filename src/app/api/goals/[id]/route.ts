import { eq } from "drizzle-orm";
import { bad, body, json, type RouteCtx } from "@/lib/api";
import { getDb, schema } from "@/lib/db";

export async function PATCH(request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const input = await body<{ text?: string; done?: boolean }>(request);
  const changes: Partial<typeof schema.goals.$inferInsert> = {};
  if (input.text !== undefined) {
    if (!input.text.trim()) return bad("Text is required");
    changes.text = input.text.trim().slice(0, 200);
  }
  if (input.done !== undefined) {
    changes.done = input.done;
    changes.doneAt = input.done ? new Date() : null;
  }
  if (!Object.keys(changes).length) return bad("Nothing to change");
  const db = await getDb();
  const [row] = await db.update(schema.goals).set(changes).where(eq(schema.goals.id, id)).returning();
  return row ? json(row) : bad("Not found", 404);
}

export async function DELETE(_request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const db = await getDb();
  await db.delete(schema.goals).where(eq(schema.goals.id, id));
  return json({ ok: true });
}
