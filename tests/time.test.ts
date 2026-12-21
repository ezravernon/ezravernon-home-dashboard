import { afterEach, describe, expect, it } from "vitest";
import { buildZoneTable, setZoneTable, toWall, wallToInstant } from "@/lib/time";

afterEach(() => setZoneTable(null));

describe("time zone", () => {
  it("round-trips wall time and instants", () => {
    const wall = "2026-12-21T09:30";
    expect(toWall(wallToInstant(wall))).toBe(wall);
  });

  it("uses the server's table instead of the browser's own rules", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    const table = buildZoneTable(now);
    // Pretend the browser's database is out of date: replace with a fixed UTC-8 table.
    setZoneTable({ ...table, changes: [[table.start, -480]] });
    expect(toWall(now)).toBe("2026-12-21T04:00");
    setZoneTable(table);
    expect(toWall(now)).toBe(new Date(now.getTime()).toLocaleString("sv-SE", { timeZone: "America/Vancouver" }).slice(0, 16).replace(" ", "T"));
  });
});
