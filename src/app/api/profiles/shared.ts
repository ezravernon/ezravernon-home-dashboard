import { eq, ne } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/** Only one profile can be the owner (the one with fitness stats). */
export async function setOwner(profileId: string) {
  const db = await getDb();
  await db.update(schema.profiles).set({ isOwner: false }).where(ne(schema.profiles.id, profileId));
  await db.update(schema.profiles).set({ isOwner: true }).where(eq(schema.profiles.id, profileId));
}
