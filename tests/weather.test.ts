import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeWeather } from "@/lib/weather";

const raw = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/ec-victoria.json"), "utf8"));

describe("normalizeWeather", () => {
  // Fixture was fetched Sunday 2026-12-20, 11 PM Victoria time.
  const w = normalizeWeather(raw, new Date("2026-12-21T06:10:00Z"));

  it("reads current conditions", () => {
    expect(w.current.temp).toBe(3.6);
    expect(w.current.condition).toBe("Mostly Cloudy");
  });

  it("groups day and night periods into dated days", () => {
    expect(w.days[0]).toMatchObject({ date: "2026-12-20", name: "Today", low: -1, high: null });
    expect(w.days[1]).toMatchObject({ date: "2026-12-21", name: "Monday", high: 6, low: -2, summary: "Mainly sunny" });
    expect(w.days.at(-1)).toMatchObject({ name: "Saturday", high: 7 });
    expect(w.days.length).toBe(7);
  });

  it("drops expired warnings", () => {
    const withWarn = structuredClone(raw);
    withWarn.properties.warnings = [
      { description: { en: "SNOWFALL WARNING" }, type: { en: "warning" }, expiryTime: { en: "2027-01-01T00:00:00Z" } },
      { description: { en: "OLD STATEMENT" }, type: { en: "statement" }, expiryTime: { en: "2026-12-01T00:00:00Z" } },
    ];
    const n = normalizeWeather(withWarn, new Date("2026-12-21T06:10:00Z"));
    expect(n.alerts.map((a) => a.title)).toEqual(["Snowfall Warning"]);
  });
});
