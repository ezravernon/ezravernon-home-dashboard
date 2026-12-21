import { json } from "@/lib/api";
import { kvGet, kvSet } from "@/lib/db";
import { EC_URL, normalizeWeather, type Weather } from "@/lib/weather";

/**
 * Victoria weather from Environment Canada. Cached for 10 minutes, and the
 * last good forecast is kept in the database so the wall never shows an
 * empty card if Environment Canada is briefly unreachable.
 */
let memo: { at: number; data: Weather } | undefined;

export async function GET() {
  if (memo && Date.now() - memo.at < 10 * 60_000) return json(memo.data);
  try {
    const res = await fetch(EC_URL, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Environment Canada returned ${res.status}`);
    const data = normalizeWeather(await res.json());
    memo = { at: Date.now(), data };
    await kvSet("weather:last", data).catch(() => {});
    return json(data);
  } catch (e) {
    const last = await kvGet<Weather>("weather:last").catch(() => undefined);
    if (last) return json({ ...last, stale: true });
    return json({ error: (e as Error).message }, 502);
  }
}
