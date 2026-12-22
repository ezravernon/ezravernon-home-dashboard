"use client";

import { useEffect, useRef } from "react";
import type { Instance } from "@/lib/calendar-types";
import { offMinutes, type WorkingHours } from "@/lib/working-hours";
import { dayName, dayOfWeek, formatTime, minutesBetween, toWall, todayWall } from "@/lib/time";
import { useNow } from "@/lib/client";
import { allDayOn, layoutDay } from "./layout";

const START_HOUR = 6; // scrolled to on open (earlier hours are still reachable)

export function TimeGrid({
  days,
  items,
  colors,
  use24h,
  workingHours,
  hourHeight,
  showHeader,
  onPick,
  onCreate,
}: {
  days: string[];
  items: Instance[];
  colors: Record<string, string>;
  use24h: boolean;
  /** Time outside these hours is shaded. */
  workingHours?: WorkingHours;
  hourHeight: number;
  showHeader: boolean;
  onPick: (i: Instance) => void;
  onCreate: (start: string, allDay: boolean) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const now = useNow("minute");
  const today = todayWall(now);
  const nowMin = minutesBetween(`${today}T00:00`, toWall(now));
  const pxPerMin = hourHeight / 60;

  // Start scrolled to early morning, or so "now" is visible.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const target = days.includes(today) ? Math.max(START_HOUR * 60, nowMin - 120) : START_HOUR * 60;
    el.scrollTop = target * pxPerMin - 12;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.join(), hourHeight]);

  const allDay = days.map((d) => allDayOn(d, items));
  const hasAllDay = allDay.some((a) => a.length);

  return (
    <div className="tg" style={{ "--days": days.length } as React.CSSProperties}>
      {showHeader && (
        <div className="tg-head">
          <span />
          {days.map((d) => (
            <div key={d} className={`tg-day-head ${d === today ? "today" : ""}`}>
              <span className="muted small">{dayName(d, true)}</span>
              <b>{Number(d.slice(8))}</b>
            </div>
          ))}
        </div>
      )}
      {hasAllDay && (
        <div className="tg-allday">
          <span className="muted small tg-label">all-day</span>
          {allDay.map((list, i) => (
            <div key={days[i]} className="tg-allday-col">
              {list.map((inst) => (
                <button key={inst.key} className={`ev ev-allday ${evClass(inst)}`} style={evStyle(colors[inst.calendarId])} onClick={() => onPick(inst)}>
                  {inst.title}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="tg-scroll" ref={scroller}>
        <div className="tg-body" style={{ height: 24 * hourHeight }}>
          <div className="tg-hours">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} style={{ top: h * hourHeight }}>
                {h === 0 ? "" : use24h ? `${String(h).padStart(2, "0")}:00` : `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <div
              key={d}
              className="tg-col"
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                const y = e.nativeEvent.offsetY;
                const minutes = Math.floor(y / pxPerMin / 30) * 30;
                onCreate(`${d}T${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`, false);
              }}
            >
              {workingHours?.enabled &&
                offMinutes(workingHours, dayOfWeek(d)).map(([from, to]) => (
                  <div key={from} className="off-hours" style={{ top: from * pxPerMin, height: (to - from) * pxPerMin }} />
                ))}
              {layoutDay(d, items).map((p) => (
                <button
                  key={p.inst.key}
                  className={`ev ev-timed ${p.height * pxPerMin < 34 ? "short" : ""} ${evClass(p.inst)}`}
                  style={{
                    ...evStyle(colors[p.inst.calendarId]),
                    top: p.top * pxPerMin,
                    height: Math.max(18, p.height * pxPerMin - 2),
                    left: `calc(${(p.col / p.cols) * 100}% + 2px)`,
                    width: `calc(${100 / p.cols}% - 4px)`,
                  }}
                  onClick={() => onPick(p.inst)}
                >
                  <span className="ev-title">{p.inst.title}</span>
                  <span className="ev-time">
                    {formatTime(p.inst.start, use24h)}
                    {p.inst.location ? ` · ${p.inst.location}` : ""}
                  </span>
                  {p.inst.notes && p.height * pxPerMin >= 56 && <span className="ev-notes">{p.inst.notes}</span>}
                </button>
              ))}
              {d === today && <div className="now-line" style={{ top: nowMin * pxPerMin }} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Focus and out-of-office are striped; declined invitations are crossed out. */
export const evClass = (i: Instance) => `${i.type === "event" ? "" : "block"} ${i.response === "declined" ? "declined" : ""}`;

export const evStyle = (color = "#888") =>
  ({ "--ev": color, background: `color-mix(in srgb, ${color} 22%, var(--card))` }) as React.CSSProperties;
