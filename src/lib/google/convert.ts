/** Translates events between Google's format and the dashboard's (wall-clock times, one RRULE). */
import type { EventRow, InviteResponse, SyncFields } from "../db/schema";
import { getRulePart, setRulePart, untilValue } from "../recurrence";
import { TZ, addDays, isAllDayString, toWall, wallToFake, wallToInstant } from "../time";

export type GoogleTime = { date?: string | null; dateTime?: string | null; timeZone?: string | null };

export type GoogleEvent = {
  id: string;
  iCalUID?: string;
  status?: "confirmed" | "tentative" | "cancelled";
  eventType?: string;
  updated?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: GoogleTime;
  end?: GoogleTime;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: GoogleTime;
  organizer?: { self?: boolean };
  attendees?: Array<{ email?: string; self?: boolean; responseStatus?: InviteResponse; comment?: string }>;
  attendeesOmitted?: boolean;
  extendedProperties?: { private?: Record<string, string> };
};

/** Marks focus time and out-of-office blocks made on the dashboard. */
const TYPE_KEY = "homeDashboardType";

export const googleTimeToWall = (t: GoogleTime): string => t.date ?? toWall(new Date(t.dateTime!));

const compact = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** "20261221", "20261221T093000" or "...Z" in the given zone -> dashboard wall time. */
function stampToWall(stamp: string, zone?: string): string {
  const date = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
  if (stamp.length === 8) return date;
  const wall = `${date}T${stamp.slice(9, 11)}:${stamp.slice(11, 13)}`;
  if (stamp.endsWith("Z")) return toWall(new Date(`${wall}:00Z`));
  if (!zone || zone === TZ) return wall;
  const inZone = (d: Date) => new Date(`${d.toLocaleString("sv-SE", { timeZone: zone }).replace(" ", "T")}Z`).getTime();
  const target = wallToFake(wall).getTime();
  let guess = target;
  for (let i = 0; i < 2; i++) guess = target - (inZone(new Date(guess)) - guess);
  return toWall(new Date(guess));
}

/** Google descriptions can be HTML; the dashboard shows plain text. */
export function htmlToText(html: string): string {
  if (!/<\/?[a-z][^>]*>/i.test(html)) return html;
  return html
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function fromGoogle(e: GoogleEvent): SyncFields {
  const allDay = !!e.start?.date;
  const start = googleTimeToWall(e.start!);
  let end = googleTimeToWall(e.end!);
  if (allDay && end <= start) end = addDays(start, 1);

  let rrule: string | null = null;
  const exdates: string[] = [];
  for (const line of e.recurrence ?? []) {
    const colon = line.indexOf(":");
    const head = line.slice(0, colon);
    const value = line.slice(colon + 1);
    if (head === "RRULE") {
      const until = getRulePart(value, "UNTIL");
      rrule = until ? setRulePart(value, "UNTIL", untilValue(stampToWall(until))) : value;
    } else if (head.startsWith("EXDATE")) {
      const zone = /TZID=([^;:]+)/.exec(head)?.[1] ?? e.start?.timeZone ?? undefined;
      for (const stamp of value.split(",")) exdates.push(allDay ? stampToWall(stamp.slice(0, 8)) : stampToWall(stamp, zone));
    }
  }
  const marked = e.extendedProperties?.private?.[TYPE_KEY];
  return {
    type: marked === "focus" || e.eventType === "focusTime" ? "focus" : marked === "ooo" || e.eventType === "outOfOffice" ? "ooo" : "event",
    title: e.summary?.trim() || "(No title)",
    notes: e.description ? htmlToText(e.description) || null : null,
    location: e.location?.trim() || null,
    allDay,
    start,
    end,
    rrule,
    exdates,
  };
}

/** The user's answer if someone else invited them, otherwise null. */
export function inviteResponse(e: GoogleEvent): InviteResponse | null {
  if (e.organizer?.self) return null;
  return e.attendees?.find((a) => a.self)?.responseStatus ?? null;
}

export const fieldsOf = (row: EventRow): SyncFields => ({
  type: row.type,
  title: row.title,
  notes: row.notes,
  location: row.location,
  allDay: row.allDay,
  start: row.start,
  end: row.end,
  rrule: row.rrule,
  exdates: row.exdates,
});

export const sameTiming = (a: SyncFields, b: SyncFields) => a.allDay === b.allDay && a.start === b.start && a.end === b.end && a.rrule === b.rrule;

// Both kinds are always sent, because a patch keeps whatever it doesn't mention.
const googleTime = (wall: string): GoogleTime =>
  isAllDayString(wall) ? { date: wall, dateTime: null, timeZone: null } : { date: null, dateTime: wallToInstant(wall).toISOString(), timeZone: TZ };

function recurrenceLines(f: SyncFields): string[] {
  if (!f.rrule) return [];
  let rule = f.rrule;
  const until = getRulePart(rule, "UNTIL");
  if (until) {
    // Google wants a plain date for all-day series and UTC for the rest.
    rule = setRulePart(rule, "UNTIL", f.allDay ? until.slice(0, 8) : compact(wallToInstant(`${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}T${until.slice(9, 11) || "23"}:${until.slice(11, 13) || "59"}`)));
  }
  const lines = [`RRULE:${rule}`];
  for (const d of f.exdates) {
    const stamp = d.replace(/[-:]/g, "");
    lines.push(f.allDay ? `EXDATE;VALUE=DATE:${stamp}` : `EXDATE;TZID=${TZ}:${stamp}00`);
  }
  return lines;
}

/**
 * The request body for a change. With `base`, only what differs is sent, which
 * leaves guests, reminders, video links and formatting in Google alone.
 */
export function toGoogle(f: SyncFields, base?: SyncFields | null, isOccurrence = false): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!base || f.title !== base.title) out.summary = f.title;
  if (!base || f.notes !== base.notes) out.description = f.notes ?? "";
  if (!base || f.location !== base.location) out.location = f.location ?? "";
  if (!base || !sameTiming(f, base)) {
    out.start = googleTime(f.start);
    out.end = googleTime(f.end);
    if (!isOccurrence && (f.rrule || base?.rrule)) out.recurrence = recurrenceLines(f);
  }
  if (!base) for (const t of [out.start, out.end] as GoogleTime[]) for (const k of ["date", "dateTime", "timeZone"] as const) if (t[k] === null) delete t[k];
  if (base ? f.type !== base.type : f.type !== "event") out.extendedProperties = { private: { [TYPE_KEY]: f.type } };
  return out;
}
