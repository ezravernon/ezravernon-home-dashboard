import type { WorkingHours } from "../working-hours";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

export type EventType = "event" | "focus";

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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    calendarId: uuid("calendar_id").notNull().references(() => calendars.id, { onDelete: "cascade" }),
    /** iCalendar UID, kept from the Google import so re-imports don't duplicate. */
    uid: text("uid"),
    /** "event" | "focus" (uninterrupted work) */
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_calendar_idx").on(t.calendarId), index("events_start_idx").on(t.start)],
);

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
