"use client";

import { Card } from "@/components/Card";
import { onCalendars, useCalendars, useInstances } from "@/components/calendar/useCalendar";
import { itemsOn } from "@/components/calendar/layout";
import { evClass, evStyle } from "@/components/calendar/TimeGrid";
import { useNow } from "@/lib/client";
import { addDays, formatTime, todayWall, toWall } from "@/lib/time";
import type { WidgetProps } from "../types";

/** A compact list of what's left today and what's on tomorrow. */
export default function AgendaWidget({ profile }: WidgetProps) {
  const now = useNow("minute");
  const today = todayWall(now);
  const { available, visible, colors } = useCalendars(profile);
  const { instances: all } = useInstances(today, addDays(today, 2), available.map((c) => c.id));
  const instances = onCalendars(all, visible);
  const use24h = !!profile.settings?.clock24h;
  const nowWall = toWall(now);
  const days = [
    { label: "Today", items: itemsOn(today, instances).filter((i) => i.allDay || i.end > nowWall) },
    { label: "Tomorrow", items: itemsOn(addDays(today, 1), instances) },
  ];
  return (
    <Card title="Up next">
      <div className="scroll agenda">
        {days.map((d) => (
          <div key={d.label}>
            <div className="agenda-day muted small">{d.label}</div>
            {d.items.length === 0 && <div className="muted small agenda-empty">Nothing planned</div>}
            {d.items.map((i) => (
              <div key={i.key} className={`agenda-item ${evClass(i)}`} style={evStyle(colors[i.calendarId])}>
                <span className="agenda-time">{i.allDay ? "All day" : formatTime(i.start, use24h)}</span>
                <span className="agenda-title">{i.title}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Card>
  );
}
