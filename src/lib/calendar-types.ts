/** Shapes shared by the calendar API and UI. */

import type { EventType, InviteResponse } from "./db/schema";

export type CalendarInfo = {
  id: string;
  name: string;
  color: string;
  profileId: string | null;
  kind: "household" | "personal" | "other" | "holidays";
  readOnly?: boolean;
  /** Syncs with a Google calendar. */
  google?: boolean;
  googlePrimary?: boolean;
};

/** One occurrence of an event, as shown on the calendar. */
export type Instance = {
  key: string;
  eventId: string;
  /** The series this occurrence belongs to (the event itself if not recurring). */
  seriesId: string;
  calendarId: string;
  type: EventType;
  autoDecline: boolean;
  /** Set on invitations from someone else. */
  response: InviteResponse | null;
  title: string;
  notes: string | null;
  location: string | null;
  allDay: boolean;
  start: string;
  end: string;
  /** Part of a recurring series (including an edited occurrence). */
  recurring: boolean;
  rrule: string | null;
  /** For recurring occurrences: the unedited start that identifies this occurrence. */
  originalStart: string | null;
  readOnly?: boolean;
};

export type EventInput = {
  calendarId: string;
  /** Left out = unchanged, or an ordinary event when creating. */
  type?: EventType;
  autoDecline?: boolean;
  title: string;
  notes?: string | null;
  location?: string | null;
  allDay: boolean;
  start: string;
  end: string;
  rrule?: string | null;
};

export type EditScope = "this" | "following" | "all";

export const HOLIDAYS_CALENDAR: CalendarInfo = {
  id: "holidays",
  name: "Holidays (BC)",
  color: "#f5b83d",
  profileId: null,
  kind: "holidays",
  readOnly: true,
};
