"use client";

import { useApi } from "@/lib/client";
import type { Weather } from "@/lib/weather";

/** Shared by the weather widget and the morning banner. Refreshes every 10 minutes. */
export function useWeather() {
  return useApi<Weather & { stale?: boolean }>("/api/weather", 10 * 60_000);
}

export const degrees = (n: number | null) => (n === null ? "–" : `${Math.round(n)}°`);
