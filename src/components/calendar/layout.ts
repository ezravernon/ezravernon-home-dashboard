import type { Instance } from "@/lib/calendar-types";
import { addDays, minutesBetween } from "@/lib/time";

export type Positioned = { inst: Instance; top: number; height: number; col: number; cols: number };

/** Minutes from the start of `day` for a wall time, clamped to the day. */
function minuteOfDay(day: string, wall: string) {
  return Math.max(0, Math.min(1440, minutesBetween(`${day}T00:00`, wall)));
}

/** Lay out a day's timed events side by side where they overlap. */
export function layoutDay(day: string, items: Instance[]): Positioned[] {
  const timed = items
    .filter((i) => !i.allDay && i.start < `${addDays(day, 1)}T00:00` && (i.end > `${day}T00:00` || i.start === i.end))
    .map((inst) => {
      const top = minuteOfDay(day, inst.start);
      const bottom = Math.max(top + 20, minuteOfDay(day, inst.end));
      return { inst, top, height: bottom - top, col: 0, cols: 1 };
    })
    .sort((a, b) => a.top - b.top || b.height - a.height);

  let cluster: Positioned[] = [];
  let clusterEnd = -1;
  const columnsEnd: number[] = [];
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1));
    cluster.forEach((p) => (p.cols = cols));
    cluster = [];
    columnsEnd.length = 0;
  };
  for (const p of timed) {
    if (p.top >= clusterEnd) flush();
    let col = columnsEnd.findIndex((end) => end <= p.top);
    if (col === -1) col = columnsEnd.length;
    columnsEnd[col] = p.top + p.height;
    p.col = col;
    cluster.push(p);
    clusterEnd = Math.max(clusterEnd, p.top + p.height);
  }
  flush();
  return timed;
}

/** All-day (and multi-day) items touching a date. */
export const allDayOn = (day: string, items: Instance[]) =>
  items.filter((i) => i.allDay && i.start <= day && i.end > day);

/** Everything that appears on a date (for month cells and lists). */
export const itemsOn = (day: string, items: Instance[]) =>
  items.filter((i) =>
    i.allDay ? i.start <= day && i.end > day : i.start.slice(0, 10) <= day && (i.end > `${day}T00:00` || i.start.slice(0, 10) === day),
  );
