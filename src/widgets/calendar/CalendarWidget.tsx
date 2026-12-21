"use client";

import { CalendarView } from "@/components/calendar/CalendarView";
import type { WidgetProps } from "../types";

export default function CalendarWidget({ profile, placement }: WidgetProps) {
  return (
    <section className="card widget calendar-widget">
      <CalendarView profile={profile} compact initialMode={placement.w >= 9 ? "week" : "day"} />
    </section>
  );
}
