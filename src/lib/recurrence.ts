/**
 * Recurring events.
 *
 * A series is stored once with an RRULE body ("FREQ=WEEKLY;BYDAY=MO") and its
 * first occurrence's wall-clock start. Occurrences are expanded on demand in
 * "fake UTC" (see time.ts), so DST never shifts them. UNTIL values are also
 * wall-clock, written as YYYYMMDDTHHMMSSZ.
 */
import { RRule, rrulestr } from "rrule";
import { fakeToWall, isAllDayString, minutesBetween, wallToFake, addMinutes, addDays } from "./time";

export type EventLike = {
  id: string;
  start: string;
  end: string;
  allDay: boolean;
  rrule: string | null;
  exdates: string[];
};

export type Occurrence = { start: string; end: string };

const icsStamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function ruleFor(event: Pick<EventLike, "start" | "rrule">): RRule | null {
  if (!event.rrule) return null;
  try {
    return rrulestr(`DTSTART:${icsStamp(wallToFake(event.start))}\nRRULE:${event.rrule}`, { forceset: false }) as RRule;
  } catch {
    return null;
  }
}

/** Duration in minutes (all-day events: whole days in minutes). */
export const durationOf = (e: Pick<EventLike, "start" | "end">) => Math.max(0, minutesBetween(e.start, e.end));

/**
 * Occurrences of one event overlapping [from, to) where from/to are dates
 * ("YYYY-MM-DD", `to` exclusive). Non-recurring events return themselves if they overlap.
 */
export function occurrences(event: EventLike, from: string, to: string): Occurrence[] {
  // Overlaps [from 00:00, to 00:00): starts before the range ends and ends after it starts.
  // Zero-length events count if they start inside the range.
  const overlaps = (s: string, e: string) => {
    if (s.slice(0, 10) >= to) return false;
    const fromKey = isAllDayString(e) ? from : `${from}T00:00`;
    return e > fromKey || (s === e && s.slice(0, 10) >= from);
  };
  if (!event.rrule) return overlaps(event.start, event.end) ? [{ start: event.start, end: event.end }] : [];

  const rule = ruleFor(event);
  if (!rule) return overlaps(event.start, event.end) ? [{ start: event.start, end: event.end }] : [];
  const dur = durationOf(event);
  const lookBack = Math.ceil(dur / 1440) + 1;
  const after = wallToFake(addDays(from, -lookBack));
  const before = wallToFake(to);
  const ex = new Set(event.exdates);
  const out: Occurrence[] = [];
  for (const d of rule.between(after, before, true)) {
    const start = fakeToWall(d, event.allDay);
    if (ex.has(start)) continue;
    const endStr = event.allDay ? addDays(start, Math.round(dur / 1440)) : addMinutes(start, dur);
    if (overlaps(start, endStr)) out.push({ start, end: endStr });
  }
  return out;
}

/** Wall time to an RRULE UNTIL value. */
export const untilValue = (wall: string) => icsStamp(wallToFake(isAllDayString(wall) ? `${wall}T23:59:59` : wall));

/** Replace or add a part (e.g. UNTIL) in an RRULE body; null value removes it. */
export function setRulePart(rrule: string, key: string, value: string | null): string {
  const parts = rrule.split(";").filter((p) => p && !p.toUpperCase().startsWith(`${key}=`));
  if (value !== null) parts.push(`${key}=${value}`);
  return parts.join(";");
}

export function getRulePart(rrule: string, key: string): string | undefined {
  return rrule
    .split(";")
    .find((p) => p.toUpperCase().startsWith(`${key}=`))
    ?.split("=")[1];
}

/**
 * Split a series at `at` (an occurrence start): returns the RRULE for the part
 * before (ending just before `at`) and the RRULE for the part from `at` on.
 */
export function splitRule(event: Pick<EventLike, "start" | "rrule" | "allDay">, at: string) {
  const rrule = event.rrule ?? "";
  const rule = ruleFor(event);
  const atFake = wallToFake(at);
  const endBefore = event.allDay ? addDays(at, -1) : addMinutes(at, -1);
  let before = setRulePart(setRulePart(rrule, "COUNT", null), "UNTIL", untilValue(endBefore));
  let afterRule = rrule;
  const count = getRulePart(rrule, "COUNT");
  if (count && rule) {
    const used = rule.between(wallToFake(event.start), atFake, true).filter((d) => d < atFake).length;
    afterRule = setRulePart(rrule, "COUNT", String(Math.max(1, Number(count) - used)));
    before = setRulePart(setRulePart(rrule, "UNTIL", null), "COUNT", String(Math.max(1, used)));
  }
  return { before, after: afterRule };
}

/* ------------------------------------------------------------------------ */
/* Simple recurrence editor model <-> RRULE                                   */
/* ------------------------------------------------------------------------ */

export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;

export type RepeatModel = {
  freq: "none" | "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  /** WEEKLY: BYDAY codes */
  byDay: string[];
  /** MONTHLY: same date each month, or e.g. "second Tuesday" */
  monthlyMode: "date" | "weekday";
  ends: "never" | "on" | "after";
  until: string; // date
  count: number;
};

/** The weekday code and its position in the month ("2TU", "-1FR") for a date. */
export function nthWeekday(date: string): string {
  const d = wallToFake(date);
  const code = WEEKDAYS[(d.getUTCDay() + 6) % 7];
  const nth = Math.ceil(d.getUTCDate() / 7);
  const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return d.getUTCDate() + 7 > daysInMonth && nth >= 4 ? `-1${code}` : `${nth}${code}`;
}

export function defaultRepeat(start: string): RepeatModel {
  return {
    freq: "none",
    interval: 1,
    byDay: [WEEKDAYS[(wallToFake(start).getUTCDay() + 6) % 7]],
    monthlyMode: "date",
    ends: "never",
    until: addDays(start.slice(0, 10), 90),
    count: 10,
  };
}

export function buildRRule(m: RepeatModel, start: string): string | null {
  if (m.freq === "none") return null;
  const parts = [`FREQ=${m.freq}`];
  if (m.interval > 1) parts.push(`INTERVAL=${m.interval}`);
  if (m.freq === "WEEKLY" && m.byDay.length) parts.push(`BYDAY=${WEEKDAYS.filter((d) => m.byDay.includes(d)).join(",")}`);
  if (m.freq === "MONTHLY" && m.monthlyMode === "weekday") parts.push(`BYDAY=${nthWeekday(start.slice(0, 10))}`);
  if (m.ends === "on" && m.until) parts.push(`UNTIL=${untilValue(m.until)}`);
  if (m.ends === "after" && m.count > 0) parts.push(`COUNT=${m.count}`);
  return parts.join(";");
}

/** Parse an RRULE into the simple editor model, or null if it uses parts the editor can't show. */
export function parseRRule(rrule: string | null, start: string): RepeatModel | null {
  const m = defaultRepeat(start);
  if (!rrule) return m;
  const known = new Set(["FREQ", "INTERVAL", "BYDAY", "UNTIL", "COUNT", "WKST", "BYMONTHDAY", "BYMONTH"]);
  const map: Record<string, string> = {};
  for (const part of rrule.split(";")) {
    const [k, v] = part.split("=");
    if (!k) continue;
    if (!known.has(k.toUpperCase())) return null;
    map[k.toUpperCase()] = v;
  }
  const freq = map.FREQ as RepeatModel["freq"];
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) return null;
  m.freq = freq;
  m.interval = Number(map.INTERVAL ?? 1);
  const startDate = wallToFake(start);
  if (map.BYMONTHDAY && !(freq === "MONTHLY" && Number(map.BYMONTHDAY) === startDate.getUTCDate())) return null;
  if (map.BYMONTH && !(freq === "YEARLY" && Number(map.BYMONTH) === startDate.getUTCMonth() + 1)) return null;
  if (map.BYDAY) {
    if (freq === "WEEKLY") {
      const days = map.BYDAY.split(",");
      if (days.some((d) => !WEEKDAYS.includes(d as (typeof WEEKDAYS)[number]))) return null;
      m.byDay = days;
    } else if (freq === "MONTHLY" && map.BYDAY === nthWeekday(start.slice(0, 10))) {
      m.monthlyMode = "weekday";
    } else return null;
  }
  if (map.UNTIL) {
    m.ends = "on";
    const u = map.UNTIL;
    m.until = `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}`;
  } else if (map.COUNT) {
    m.ends = "after";
    m.count = Number(map.COUNT);
  }
  return m;
}

/** Human description, e.g. "every week on Monday, Wednesday". */
export function describeRule(event: Pick<EventLike, "start" | "rrule">): string {
  const rule = ruleFor(event);
  if (!rule) return "";
  try {
    return rule.toText();
  } catch {
    return event.rrule ?? "";
  }
}
