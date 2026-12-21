"use client";

import { useApp } from "@/components/AppContext";
import { CalendarView } from "@/components/calendar/CalendarView";

export default function CalendarPage() {
  const { profile } = useApp();
  if (!profile) return null;
  return (
    <section className="card calendar-page">
      <CalendarView profile={profile} initialMode="week" />
    </section>
  );
}
