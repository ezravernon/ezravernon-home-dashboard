import type { EventInput } from "./calendar-types";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Returns an error message, or null if the event is valid. */
export function validateEvent(e: Partial<EventInput>): string | null {
  if (!e.title?.trim()) return "Title is required";
  if (!e.calendarId) return "Choose a calendar";
  if (e.type && !["event", "focus", "ooo"].includes(e.type)) return "Unknown event type";
  if (e.type === "focus" && e.allDay) return "Focus time needs a start and end time";
  const re = e.allDay ? DATE : DATETIME;
  if (!e.start || !re.test(e.start) || !e.end || !re.test(e.end)) return "Invalid start or end";
  if (e.allDay ? e.end <= e.start : e.end < e.start) return "The event ends before it starts";
  if (e.rrule && !/(^|;)FREQ=(SECONDLY|MINUTELY|HOURLY|DAILY|WEEKLY|MONTHLY|YEARLY)(;|$)/i.test(e.rrule)) return "Invalid repeat rule";
  return null;
}
