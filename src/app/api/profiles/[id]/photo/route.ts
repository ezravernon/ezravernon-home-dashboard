import { eq } from "drizzle-orm";
import { bad, body, json, type RouteCtx } from "@/lib/api";
import { getDb, schema } from "@/lib/db";

const MAX_BYTES = 400_000;
const PREFIX = "data:image/jpeg;base64,";

/** The profile's picture. The URL carries ?v=<photoVersion>, so it can be cached for good. */
export async function GET(_request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const db = await getDb();
  const [row] = await db.select().from(schema.profilePhotos).where(eq(schema.profilePhotos.profileId, id));
  if (!row) return bad("Not found", 404);
  return new Response(new Uint8Array(Buffer.from(row.data, "base64")), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** PUT { image } – a square JPEG data URL made by the photo cropper. */
export async function PUT(request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const { image } = await body<{ image?: string }>(request);
  if (typeof image !== "string" || !image.startsWith(PREFIX)) return bad("Send a JPEG picture");
  const bytes = Buffer.from(image.slice(PREFIX.length), "base64");
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bad("Send a JPEG picture");
  if (bytes.length > MAX_BYTES) return bad("That picture is too large", 413);
  const db = await getDb();
  const [profile] = await db.select({ id: schema.profiles.id }).from(schema.profiles).where(eq(schema.profiles.id, id));
  if (!profile) return bad("Not found", 404);
  const data = bytes.toString("base64");
  await db
    .insert(schema.profilePhotos)
    .values({ profileId: id, data })
    .onConflictDoUpdate({ target: schema.profilePhotos.profileId, set: { data } });
  const [row] = await db.update(schema.profiles).set({ photoVersion: Date.now().toString(36) }).where(eq(schema.profiles.id, id)).returning();
  return json(row);
}

export async function DELETE(_request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const db = await getDb();
  await db.delete(schema.profilePhotos).where(eq(schema.profilePhotos.profileId, id));
  const [row] = await db.update(schema.profiles).set({ photoVersion: null }).where(eq(schema.profiles.id, id)).returning();
  return row ? json(row) : bad("Not found", 404);
}
