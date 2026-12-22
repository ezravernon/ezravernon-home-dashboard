import "server-only";
import Holidays from "date-holidays";
import { and, eq, inArray, isNotNull, isNull, gt, lt, or } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { EventRow } from "./db/schema";
import { occurrences } from "./recurrence";
import { addDays } from "./time";
import { HOLIDAYS_CALENDAR, type CalendarInfo, type Instance } from "./calendar-types";

export async function ensureHouseholdCalendar() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.calendars)
    .where(and(isNull(schema.calendars.profileId), eq(schema.calendars.kind, "household")));
  if (rows.length) return rows[0];
  const [cal] = await db.insert(schema.calendars).values({ name: "Household", color: "#8cc63f", kind: "household" }).returning();
  return cal;
}

export async function calendarFor(id: string) {
  const db = await getDb();
  return (await db.select().from(schema.calendars).where(eq(schema.calendars.id, id))).at(0);
}

export async function listCalendars(): Promise<CalendarInfo[]> {
  await ensureHouseholdCalendar();
  const db = await getDb();
  const rows = await db.select().from(schema.calendars).orderBy(schema.calendars.createdAt);
  const order = { household: 0, personal: 1, other: 2, holidays: 3 } as const;
  return [
    ...rows.map((r) => ({ id: r.id, name: r.name, color: r.color, profileId: r.profileId, kind: r.kind as CalendarInfo["kind"], readOnly: r.googleReadOnly, google: !!r.googleId, googlePrimary: r.googlePrimary })),
    HOLIDAYS_CALENDAR,
  ].sort((a, b) => order[a.kind] - order[b.kind]);
}

const holidays = new Holidays("CA", "BC");

function holidayInstances(from: string, to: string): Instance[] {
  const out: Instance[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
    for (const h of holidays.getHolidays(year)) {
      if (h.type !== "public" && h.type !== "observance") continue;
      const date = h.date.slice(0, 10);
      if (date < from || date >= to) continue;
      out.push({
        key: `holiday:${date}:${h.name}`,
        eventId: `holiday:${date}`,
        seriesId: `holiday:${date}`,
        calendarId: HOLIDAYS_CALENDAR.id,
        type: "event",
        autoDecline: false,
        response: null,
        title: h.name,
        notes: h.type === "public" ? "Statutory holiday" : null,
        location: null,
        allDay: true,
        start: date,
        end: addDays(date, 1),
        recurring: false,
        rrule: null,
        originalStart: null,
        readOnly: true,
      });
    }
  }
  return out;
}

export function toInstances(row: EventRow, from: string, to: string, parent?: EventRow): Instance[] {
  return occurrences(row, from, to).map((o) => ({
    key: `${row.id}:${o.start}`,
    eventId: row.id,
    seriesId: row.parentId ?? row.id,
    calendarId: row.calendarId,
    type: row.type,
    autoDecline: row.autoDecline,
    response: row.response,
    title: row.title,
    notes: row.notes,
    location: row.location,
    allDay: row.allDay,
    start: o.start,
    end: o.end,
    recurring: !!row.rrule || !!row.parentId,
    rrule: row.rrule ?? parent?.rrule ?? null,
    originalStart: row.rrule ? o.start : row.originalStart,
  }));
}

/** All occurrences between two dates (`to` exclusive), sorted, for the given calendars. */
export async function instancesBetween(from: string, to: string, calendarIds?: string[]): Promise<Instance[]> {
  const db = await getDb();
  const ids = calendarIds?.filter((id) => id !== HOLIDAYS_CALENDAR.id);
  const inCalendars = ids ? inArray(schema.events.calendarId, ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]) : undefined;
  const rows = await db
    .select()
    .from(schema.events)
    .where(
      and(
        inCalendars,
        or(
          isNotNull(schema.events.rrule),
          and(lt(schema.events.start, to), gt(schema.events.end, from)),
          // zero-length or exactly-midnight-ending events on the first day
          and(lt(schema.events.start, to), eq(schema.events.start, schema.events.end)),
        ),
      ),
    );
  const readOnly = new Set(
    (await db.select({ id: schema.calendars.id }).from(schema.calendars).where(eq(schema.calendars.googleReadOnly, true))).map((c) => c.id),
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out = rows.flatMap((r) => toInstances(r, from, to, r.parentId ? byId.get(r.parentId) : undefined));
  for (const i of out) if (readOnly.has(i.calendarId)) i.readOnly = true;
  if (!calendarIds || calendarIds.includes(HOLIDAYS_CALENDAR.id)) out.push(...holidayInstances(from, to));
  return out.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : Number(b.allDay) - Number(a.allDay)));
}
