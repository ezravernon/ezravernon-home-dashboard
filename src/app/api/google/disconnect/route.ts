import { json } from "@/lib/api";
import { disconnect } from "@/lib/google/client";

/** Signs out of Google. Events stay; connecting again picks up where it left off. */
export async function POST() {
  await disconnect();
  return json({ ok: true });
}
