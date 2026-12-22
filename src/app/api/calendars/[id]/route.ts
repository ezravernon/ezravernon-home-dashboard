import { eq } from "drizzle-orm";
import { bad, body, json, pick, type RouteCtx } from "@/lib/api";
import { normalizeHex } from "@/lib/color";
import { getDb, schema } from "@/lib/db";

export async function PATCH(request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const input = await body<{ name?: string; color?: string; profileId?: string | null }>(request);
  if (input.color !== undefined) {
    const color = normalizeHex(input.color);
    if (!color) return bad("Colours look like #5b8cff");
    input.color = color;
  }
  if (input.name !== undefined && !input.name.trim()) return bad("Name is required");
  const db = await getDb();
  const [cal] = await db.select().from(schema.calendars).where(eq(schema.calendars.id, id));
  if (!cal) return bad("Not found", 404);
  const changes = pick(input, cal.kind === "other" ? ["name", "color", "profileId"] : ["color"]);
  if (Object.keys(changes).length) await db.update(schema.calendars).set(changes).where(eq(schema.calendars.id, id));
  return json({ ...cal, ...changes });
}

/** Deleting a calendar deletes its events. The household and personal calendars can't be deleted. */
export async function DELETE(_request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const db = await getDb();
  const [cal] = await db.select().from(schema.calendars).where(eq(schema.calendars.id, id));
  if (!cal) return bad("Not found", 404);
  if (cal.kind !== "other") return bad("This calendar can't be deleted");
  await db.delete(schema.calendars).where(eq(schema.calendars.id, id));
  return json({ ok: true });
}
