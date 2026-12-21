import { describe, expect, it } from "vitest";
import { buildRRule, defaultRepeat, occurrences, parseRRule, splitRule } from "@/lib/recurrence";

const base = { id: "1", allDay: false, exdates: [] as string[] };

describe("occurrences", () => {
  it("returns a one-off event in range", () => {
    expect(occurrences({ ...base, start: "2026-12-21T09:00", end: "2026-12-21T10:00", rrule: null }, "2026-12-21", "2026-12-22")).toHaveLength(1);
    expect(occurrences({ ...base, start: "2026-12-21T09:00", end: "2026-12-21T10:00", rrule: null }, "2026-12-22", "2026-12-23")).toHaveLength(0);
  });

  it("keeps 9 AM across the DST change", () => {
    const e = { ...base, start: "2027-03-01T09:00", end: "2027-03-01T09:30", rrule: "FREQ=WEEKLY" };
    const occ = occurrences(e, "2027-03-01", "2027-03-29");
    expect(occ.map((o) => o.start)).toEqual(["2027-03-01T09:00", "2027-03-08T09:00", "2027-03-15T09:00", "2027-03-22T09:00"]);
  });

  it("skips exdates and respects UNTIL", () => {
    const e = { ...base, start: "2026-12-21T09:00", end: "2026-12-21T10:00", rrule: "FREQ=DAILY;UNTIL=20261224T090000Z", exdates: ["2026-12-22T09:00"] };
    expect(occurrences(e, "2026-12-01", "2027-01-01").map((o) => o.start)).toEqual(["2026-12-21T09:00", "2026-12-23T09:00", "2026-12-24T09:00"]);
  });

  it("expands yearly all-day events (birthdays)", () => {
    const e = { ...base, allDay: true, start: "1990-05-12", end: "1990-05-13", rrule: "FREQ=YEARLY" };
    expect(occurrences(e, "2027-05-01", "2027-06-01")).toEqual([{ start: "2027-05-12", end: "2027-05-13" }]);
  });

  it("includes multi-day events that started before the range", () => {
    const e = { ...base, allDay: true, start: "2026-12-20", end: "2026-12-24", rrule: null };
    expect(occurrences(e, "2026-12-22", "2026-12-23")).toHaveLength(1);
  });

  it("includes an overnight event on its second day", () => {
    const e = { ...base, start: "2026-12-21T22:00", end: "2026-12-22T02:00", rrule: null };
    expect(occurrences(e, "2026-12-22", "2026-12-23")).toHaveLength(1);
    const ending = { ...base, start: "2026-12-21T22:00", end: "2026-12-22T00:00", rrule: null };
    expect(occurrences(ending, "2026-12-22", "2026-12-23")).toHaveLength(0);
  });
});

describe("editor model", () => {
  it("round-trips weekly and monthly rules", () => {
    const start = "2026-12-08T18:00"; // 2nd Tuesday
    const m = { ...defaultRepeat(start), freq: "MONTHLY" as const, monthlyMode: "weekday" as const };
    const rule = buildRRule(m, start)!;
    expect(rule).toBe("FREQ=MONTHLY;BYDAY=2TU");
    expect(parseRRule(rule, start)?.monthlyMode).toBe("weekday");
    expect(parseRRule("FREQ=WEEKLY;BYDAY=MO,WE;INTERVAL=2", start)).toMatchObject({ freq: "WEEKLY", interval: 2, byDay: ["MO", "WE"] });
  });

  it("returns null for rules the editor can't show", () => {
    expect(parseRRule("FREQ=MONTHLY;BYSETPOS=-1;BYDAY=MO,TU,WE,TH,FR", "2026-12-31T09:00")).toBeNull();
  });
});

describe("splitRule", () => {
  it("ends the old series before the split and keeps the rest", () => {
    const e = { start: "2026-12-01T09:00", rrule: "FREQ=WEEKLY", allDay: false };
    const { before, after } = splitRule(e, "2026-12-15T09:00");
    expect(before).toBe("FREQ=WEEKLY;UNTIL=20261215T085900Z");
    expect(after).toBe("FREQ=WEEKLY");
  });

  it("splits a COUNT", () => {
    const e = { start: "2026-12-01T09:00", rrule: "FREQ=DAILY;COUNT=10", allDay: false };
    const { before, after } = splitRule(e, "2026-12-04T09:00");
    expect(before).toBe("FREQ=DAILY;COUNT=3");
    expect(after).toBe("FREQ=DAILY;COUNT=7");
  });
});
