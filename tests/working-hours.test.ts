import { describe, expect, it } from "vitest";
import { normalizeHex } from "@/lib/color";
import { offMinutes, workingMinutes, type WorkingHours } from "@/lib/working-hours";

const hours = (monday: WorkingHours["days"][number]): WorkingHours => ({ enabled: true, days: [[], monday, [], [], [], [], []] });

describe("working hours", () => {
  it("handles split days in any order", () => {
    const h = hours([{ start: "18:00", end: "20:30" }, { start: "09:00", end: "13:00" }]);
    expect(workingMinutes(h, 1)).toEqual([[540, 780], [1080, 1230]]);
    expect(offMinutes(h, 1)).toEqual([[0, 540], [780, 1080], [1230, 1440]]);
  });
  it("joins overlapping stretches and ignores backwards ones", () => {
    const h = hours([{ start: "09:00", end: "12:00" }, { start: "11:00", end: "15:00" }, { start: "20:00", end: "19:00" }]);
    expect(workingMinutes(h, 1)).toEqual([[540, 900]]);
  });
  it("shades a whole day off", () => {
    expect(offMinutes(hours([]), 0)).toEqual([[0, 1440]]);
  });
});

describe("hex colours", () => {
  it("accepts short, bare and upper-case forms", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex("1EC8F5")).toBe("#1ec8f5");
    expect(normalizeHex("teal")).toBeNull();
  });
});
