import { eq, isNull, and, ne } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/** Make sure the shared household calendar exists. */
export async function ensureHousehold() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.calendars)
    .where(and(isNull(schema.calendars.profileId), eq(schema.calendars.kind, "household")));
  if (rows.length) return rows[0];
  const [cal] = await db.insert(schema.calendars).values({ name: "Household", color: "#8cc63f", kind: "household" }).returning();
  return cal;
}

/** Only one profile can be the owner (the one with fitness stats). */
export async function setOwner(profileId: string) {
  const db = await getDb();
  await db.update(schema.profiles).set({ isOwner: false }).where(ne(schema.profiles.id, profileId));
  await db.update(schema.profiles).set({ isOwner: true }).where(eq(schema.profiles.id, profileId));
}
