import { and, eq } from "drizzle-orm";
import { bad, body, json, pick, type RouteCtx } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import type { Profile } from "@/lib/db/schema";
import { setOwner } from "../shared";

export async function PATCH(request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const input = await body<Partial<Profile>>(request);
  const db = await getDb();
  const changes = pick(input, ["name", "color", "emoji", "settings", "layout"]);
  if (changes.name !== undefined && !changes.name.trim()) return bad("Name is required");
  if (Object.keys(changes).length) await db.update(schema.profiles).set(changes).where(eq(schema.profiles.id, id));
  if (input.isOwner === true) await setOwner(id);
  if (input.isOwner === false) await db.update(schema.profiles).set({ isOwner: false }).where(eq(schema.profiles.id, id));
  // Keep the personal calendar's name and colour in step with the profile.
  if (changes.name || changes.color) {
    await db
      .update(schema.calendars)
      .set(pick({ name: changes.name, color: changes.color }, ["name", "color"]))
      .where(and(eq(schema.calendars.profileId, id), eq(schema.calendars.kind, "personal")));
  }
  const [row] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id));
  return row ? json(row) : bad("Not found", 404);
}

export async function DELETE(_request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const db = await getDb();
  await db.delete(schema.profiles).where(eq(schema.profiles.id, id));
  return json({ ok: true });
}
