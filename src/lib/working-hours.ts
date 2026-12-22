/** Working hours: when a profile is available for work, with split days allowed. */

export type HoursRange = { start: string; end: string };

export type WorkingHours = {
  enabled: boolean;
  /** Seven lists, Sunday first (like Date.getDay()). Several ranges = split hours; none = day off. */
  days: HoursRange[][];
};

const NINE_TO_FIVE: HoursRange = { start: "09:00", end: "17:00" };

export const DEFAULT_WORKING_HOURS: WorkingHours = {
  enabled: false,
  days: [[], [NINE_TO_FIVE], [NINE_TO_FIVE], [NINE_TO_FIVE], [NINE_TO_FIVE], [NINE_TO_FIVE], []],
};

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export const validRange = (r: HoursRange) => r.end > r.start;

/** Working stretches of a weekday in minutes, sorted, with overlapping ranges joined. */
export function workingMinutes(hours: WorkingHours, dow: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const ranges = (hours.days[dow] ?? []).filter(validRange).map((r): [number, number] => [minutes(r.start), minutes(r.end)]);
  for (const [start, end] of ranges.sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/** The rest of the day (what the calendar shades), in minutes. */
export function offMinutes(hours: WorkingHours, dow: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let at = 0;
  for (const [start, end] of workingMinutes(hours, dow)) {
    if (start > at) out.push([at, start]);
    at = end;
  }
  if (at < 1440) out.push([at, 1440]);
  return out;
}
