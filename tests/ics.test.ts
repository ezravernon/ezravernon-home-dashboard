import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseIcs, parseVcfBirthdays } from "@/lib/ics";
import { occurrences } from "@/lib/recurrence";

const text = readFileSync(path.join(import.meta.dirname, "fixtures/google-sample.ics"), "utf8");

describe("parseIcs", () => {
  const cal = parseIcs(text);

  it("reads the calendar name and events", () => {
    expect(cal.name).toBe("ezra@example.com");
    expect(cal.events).toHaveLength(3);
  });

  it("converts recurring series to wall time with a wall-time UNTIL and exdates", () => {
    const series = cal.events.find((e) => e.rrule)!;
    expect(series.start).toBe("2026-12-01T19:00");
    expect(series.rrule).toContain("UNTIL=20270301T005900Z");
    expect(series.exdates).toEqual(["2026-12-29T19:00"]);
    const occ = occurrences({ id: "x", ...series }, "2026-12-01", "2027-03-31").map((o) => o.start);
    expect(occ[0]).toBe("2026-12-01T19:00");
    expect(occ).not.toContain("2026-12-29T19:00");
    expect(occ.at(-1)).toBe("2027-02-23T19:00");
  });

  it("keeps edited occurrences linked by recurrence id", () => {
    const ex = cal.events.find((e) => e.recurrenceId)!;
    expect(ex.recurrenceId).toBe("2026-12-22T19:00");
    expect(ex.start).toBe("2026-12-22T20:00");
  });

  it("converts UTC times to Victoria time (UTC-7 year-round since 2026)", () => {
    const call = cal.events.find((e) => e.title === "Call with Mum")!;
    expect(call.start).toBe("2026-12-23T13:00");
  });
});

describe("parseVcfBirthdays", () => {
  it("makes yearly events from BDAY fields", () => {
    const vcf = "BEGIN:VCARD\nFN:Sam Lee\nBDAY:1991-04-02\nEND:VCARD\nBEGIN:VCARD\nFN:No Year\nBDAY:--0710\nEND:VCARD\nBEGIN:VCARD\nFN:Nobody\nEND:VCARD";
    const { events } = parseVcfBirthdays(vcf);
    expect(events.map((e) => [e.title, e.start, e.rrule])).toEqual([
      ["🎂 Sam Lee", "1991-04-02", "FREQ=YEARLY"],
      ["🎂 No Year", "2000-07-10", "FREQ=YEARLY"],
    ]);
  });
});
