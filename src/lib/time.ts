/**
 * Time helpers.
 *
 * The whole household lives in one time zone, so the calendar stores "wall
 * clock" times as plain strings with no zone:
 *   timed event:   "2026-12-21T09:30"
 *   all-day event: "2026-12-21"        (end date is exclusive, like iCalendar)
 *
 * For recurrence maths we convert a wall time to a "fake UTC" Date whose UTC
 * fields equal the wall-clock fields. Daylight-saving changes then never move
 * a 9 AM event to 8 AM, and the server (which runs in UTC) and the iPad agree.
 */

export const TZ = "America/Vancouver";
export const LOCATION = { name: "Victoria", lat: 48.4284, lon: -123.3656 };

const pad = (n: number) => String(n).padStart(2, "0");

const partsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** UTC offset in minutes from this runtime's own time zone database. */
function intlOffset(instant: Date): number {
  const p: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(instant)) p[part.type] = part.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour === 24 ? 0 : +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
}

/**
 * Offset changes for the household time zone, computed on the server (whose
 * time zone database is current) and handed to the browser. BC moved to
 * permanent UTC-7 in 2026; an iPad on an older iPadOS may not know that, so
 * the browser uses this table instead of its own rules near the present.
 */
export type ZoneTable = { start: number; end: number; changes: Array<[number, number]> };
let zoneTable: ZoneTable | null =
  typeof window !== "undefined" ? ((window as unknown as { __HD_TZ?: ZoneTable }).__HD_TZ ?? null) : null;

export function setZoneTable(table: ZoneTable | null) {
  zoneTable = table;
}

export function offsetAt(instant: Date): number {
  const t = instant.getTime();
  if (zoneTable && t >= zoneTable.start && t < zoneTable.end) {
    let off = zoneTable.changes[0][1];
    for (const [from, offset] of zoneTable.changes) if (from <= t) off = offset;
    return off;
  }
  return intlOffset(instant);
}

/** Build the table for roughly a year back and two years ahead (server side). */
export function buildZoneTable(now = new Date()): ZoneTable {
  const day = 86400000;
  const start = now.getTime() - 400 * day;
  const end = now.getTime() + 800 * day;
  const changes: Array<[number, number]> = [[start, intlOffset(new Date(start))]];
  for (let t = start + day; t < end; t += day) {
    const off = intlOffset(new Date(t));
    if (off !== changes[changes.length - 1][1]) {
      // Narrow the change down to the minute.
      let lo = t - day, hi = t;
      while (hi - lo > 60000) {
        const mid = lo + Math.floor((hi - lo) / 2);
        if (intlOffset(new Date(mid)) === off) hi = mid;
        else lo = mid;
      }
      changes.push([hi, off]);
    }
  }
  return { start, end, changes };
}

/** Wall-clock time in the household time zone for a real instant. */
export function toWall(instant: Date = new Date(), withSeconds = false): string {
  const shifted = new Date(instant.getTime() + offsetAt(instant) * 60000);
  const base = fakeToWall(shifted);
  return withSeconds ? `${base}:${pad(shifted.getUTCSeconds())}` : base;
}

export const todayWall = (instant: Date = new Date()) => toWall(instant).slice(0, 10);

export const isAllDayString = (s: string) => s.length === 10;

/** "2026-12-21T09:30" or "2026-12-21" -> fake-UTC Date. */
export function wallToFake(s: string): Date {
  const [d, t = "00:00"] = s.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm, ss = 0] = t.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, day, hh, mm, ss));
}

/** fake-UTC Date -> "YYYY-MM-DDTHH:mm" (or date only). */
export function fakeToWall(d: Date, dateOnly = false): string {
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return dateOnly ? date : `${date}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Real instant for a wall time (handles DST by checking the offset twice). */
export function wallToInstant(s: string): Date {
  const fake = wallToFake(s).getTime();
  let guess = fake;
  for (let i = 0; i < 2; i++) {
    const offset = wallToFake(toWall(new Date(guess), true)).getTime() - guess;
    guess = fake - offset;
  }
  return new Date(guess);
}

export function addDays(date: string, n: number): string {
  const d = wallToFake(date);
  d.setUTCDate(d.getUTCDate() + n);
  return fakeToWall(d, true);
}

export function addMinutes(wall: string, n: number): string {
  const d = wallToFake(wall);
  d.setUTCMinutes(d.getUTCMinutes() + n);
  return fakeToWall(d, isAllDayString(wall));
}

export function minutesBetween(a: string, b: string): number {
  return Math.round((wallToFake(b).getTime() - wallToFake(a).getTime()) / 60000);
}

/** 0 = Sunday */
export const dayOfWeek = (date: string) => wallToFake(date).getUTCDay();

/** Monday-based start of week. */
export function startOfWeek(date: string): string {
  const dow = dayOfWeek(date);
  return addDays(date, -((dow + 6) % 7));
}

export const startOfMonth = (date: string) => `${date.slice(0, 7)}-01`;

export function addMonths(date: string, n: number): string {
  const d = wallToFake(startOfMonth(date));
  d.setUTCMonth(d.getUTCMonth() + n);
  return fakeToWall(d, true);
}

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

export const monthName = (date: string, short = false) => {
  const m = MONTHS[Number(date.slice(5, 7)) - 1];
  return short ? m.slice(0, 3) : m;
};
export const dayName = (date: string, short = false) => {
  const d = DAYS[dayOfWeek(date)];
  return short ? d.slice(0, 3) : d;
};

/** "Monday, December 21" */
export const longDate = (date: string) =>
  `${dayName(date)}, ${monthName(date)} ${Number(date.slice(8, 10))}`;

/** Format "HH:mm" (or a wall time) for display. */
export function formatTime(wall: string, use24h: boolean): string {
  const t = wall.includes("T") ? wall.split("T")[1] : wall;
  const [h, m] = t.split(":").map(Number);
  if (use24h) return `${pad(h)}:${pad(m)}`;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}
