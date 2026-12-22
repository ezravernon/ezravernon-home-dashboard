import type { WorkingHours } from "../working-hours";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

export type EventType = "event" | "focus" | "ooo";

/** An invitation's answer, in Google's words. */
export type InviteResponse = "needsAction" | "accepted" | "declined" | "tentative";

/** The parts of an event that sync with Google, in the dashboard's own format. */
export type SyncFields = {
  type: EventType;
  title: string;
  notes: string | null;
  location: string | null;
  allDay: boolean;
  start: string;
  end: string;
  rrule: string | null;
  exdates: string[];
};

/** Where a widget sits on a profile's home grid (12 columns x 6 rows). */
export type WidgetPlacement = { id: string; type: string; x: number; y: number; w: number; h: number };

export type ProfileSettings = {
  clock24h?: boolean;
  workingHours?: WorkingHours;
  /** Calendars switched off with the quick toggles. */
  hiddenCalendars?: string[];
};

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  emoji: text("emoji"),
  /** Set when the profile has a photo (see profilePhotos); changes with each upload so browsers refetch it. */
  photoVersion: text("photo_version"),
  /** The owner's profile is the only one that can show the fitness widget. */
  isOwner: boolean("is_owner").notNull().default(false),
  settings: jsonb("settings").$type<ProfileSettings>().notNull().default({}),
  layout: jsonb("layout").$type<WidgetPlacement[]>().notNull().default([]),
  sort: integer("sort").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Profile pictures, kept out of the profiles table so the frequent profile polling stays small. */
export const profilePhotos = pgTable("profile_photos", {
  profileId: uuid("profile_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  /** Base64 JPEG, cropped square by the browser before upload. */
  data: text("data").notNull(),
});

export const calendars = pgTable("calendars", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  /** null = shared household calendar */
  profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "cascade" }),
  /** "household" | "personal" | "other" */
  kind: text("kind").notNull().default("other"),
  /** The Google calendar this one syncs with. */
  googleId: text("google_id"),
  googlePrimary: boolean("google_primary").notNull().default(false),
  /** Subscribed calendars can be shown but not edited. */
  googleReadOnly: boolean("google_read_only").notNull().default(false),
  /** Where the next incremental sync continues; null = read everything. */
  googleSyncToken: text("google_sync_token"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("calendars_google_idx").on(t.googleId)]);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    calendarId: uuid("calendar_id").notNull().references(() => calendars.id, { onDelete: "cascade" }),
    /** iCalendar UID, kept from the Google import so re-imports don't duplicate. */
    uid: text("uid"),
    /** "event" | "focus" (uninterrupted work) | "ooo" (out of office) */
    type: text("type").$type<EventType>().notNull().default("event"),
    title: text("title").notNull(),
    notes: text("notes"),
    location: text("location"),
    allDay: boolean("all_day").notNull().default(false),
    /** Wall-clock strings, see src/lib/time.ts */
    start: text("start").notNull(),
    end: text("end").notNull(),
    /** RRULE body without DTSTART, e.g. "FREQ=WEEKLY;BYDAY=MO,WE". UNTIL is wall time. */
    rrule: text("rrule"),
    /** Wall-clock starts of cancelled occurrences. */
    exdates: jsonb("exdates").$type<string[]>().notNull().default([]),
    /** Set on an edited single occurrence of a recurring event. */
    parentId: uuid("parent_id").references((): AnyPgColumn => events.id, { onDelete: "cascade" }),
    originalStart: text("original_start"),
    /** Focus time and out-of-office: decline new Google invitations that overlap. */
    autoDecline: boolean("auto_decline").notNull().default(false),
    /** Set on invitations from someone else. */
    response: text("response").$type<InviteResponse>(),
    googleId: text("google_id"),
    /** The Google calendar the event is on now (differs from its calendar's until a move is synced). */
    googleCalendarId: text("google_calendar_id"),
    /** What Google and the dashboard last agreed on. Differences from it are local edits. */
    googleBase: jsonb("google_base").$type<SyncFields>(),
    /** Counts edits not sent to Google yet; 0 = in sync. */
    googleDirty: integer("google_dirty").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_calendar_idx").on(t.calendarId), index("events_start_idx").on(t.start), uniqueIndex("events_google_idx").on(t.googleCalendarId, t.googleId)],
);

/** Events deleted on the dashboard that Google hasn't been told about yet. */
export const googleDeletions = pgTable("google_deletions", {
  id: uuid("id").primaryKey().defaultRandom(),
  googleCalendarId: text("google_calendar_id").notNull(),
  googleId: text("google_id").notNull(),
});

export const todos = pgTable("todos", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** null = shared household list */
  profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  done: boolean("done").notNull().default(false),
  doneAt: timestamp("done_at", { withTimezone: true }),
  sort: integer("sort").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Each profile's goals in priority order. The first three open ones are the "top three". */
export const goals = pgTable("goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  done: boolean("done").notNull().default(false),
  doneAt: timestamp("done_at", { withTimezone: true }),
  sort: integer("sort").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Small key/value store: household settings, integration tokens, caches. */
export const kv = pgTable("kv", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Profile = typeof profiles.$inferSelect;
export type Calendar = typeof calendars.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type Todo = typeof todos.$inferSelect;
export type Goal = typeof goals.$inferSelect;
