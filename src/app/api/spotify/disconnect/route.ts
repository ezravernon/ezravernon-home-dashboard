import { json } from "@/lib/api";
import { disconnect } from "@/lib/spotify";

export async function POST() {
  await disconnect();
  return json({ ok: true });
}
