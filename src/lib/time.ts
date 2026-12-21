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

/** Wall-clock time in the household time zone for a real instant. */
export function toWall(instant: Date = new Date(), withSeconds = false): string {
  const p: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(instant)) p[part.type] = part.value;
  const base = `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  return withSeconds ? `${base}:${p.second}` : base;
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
