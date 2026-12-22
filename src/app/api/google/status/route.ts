import { json } from "@/lib/api";
import { connection, googleConfigured } from "@/lib/google/client";
import { syncStatus } from "@/lib/google/sync";

export async function GET() {
  return json({ configured: googleConfigured(), connection: await connection(), ...(await syncStatus()) });
}
