"use client";

import type { Instance } from "@/lib/calendar-types";
import { addDays, formatTime, startOfWeek, todayWall } from "@/lib/time";
import { itemsOn } from "./layout";
import { evStyle } from "./TimeGrid";

export function monthRange(anchor: string) {
  const first = startOfWeek(`${anchor.slice(0, 7)}-01`);
  return { from: first, to: addDays(first, 42) };
}

export function MonthGrid({
  anchor,
  items,
  colors,
  use24h,
  maxPerDay,
  onPickDay,
  onPick,
}: {
  anchor: string;
  items: Instance[];
  colors: Record<string, string>;
  use24h: boolean;
  maxPerDay: number;
  onPickDay: (day: string) => void;
  onPick: (i: Instance) => void;
}) {
  const { from } = monthRange(anchor);
  const today = todayWall();
  const month = anchor.slice(0, 7);
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
  return (
    <div className="month">
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
        <div key={d} className="month-dow muted small">{d}</div>
      ))}
      {days.map((d) => {
        const list = itemsOn(d, items);
        return (
          <div
            key={d}
            className={`month-cell ${d.slice(0, 7) !== month ? "out" : ""} ${d === today ? "today" : ""}`}
            onClick={(e) => e.target === e.currentTarget && onPickDay(d)}
          >
            <button className="month-num" onClick={() => onPickDay(d)}>{Number(d.slice(8))}</button>
            {list.slice(0, maxPerDay).map((inst) => (
              <button key={inst.key} className={`ev ev-chip ${inst.type === "focus" ? "focus" : ""}`} style={evStyle(colors[inst.calendarId])} onClick={() => onPick(inst)}>
                {!inst.allDay && inst.start.slice(0, 10) === d && <span className="ev-time">{formatTime(inst.start, use24h).replace(":00", "")}</span>}
                {inst.title}
              </button>
            ))}
            {list.length > maxPerDay && (
              <button className="month-more small muted" onClick={() => onPickDay(d)}>+{list.length - maxPerDay} more</button>
            )}
          </div>
        );
      })}
    </div>
  );
}
