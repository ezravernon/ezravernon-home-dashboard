import { json } from "@/lib/api";
import { disconnect } from "@/lib/coros";

export async function POST() {
  await disconnect();
  return json({ ok: true });
}
