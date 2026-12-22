import { after } from "next/server";
import { and, eq, gte } from "drizzle-orm";
import { bad, body, json, type RouteCtx } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { calendarFor } from "@/lib/calendar-server";
import { queueDeletion, syncAfterEdit, unsent } from "@/lib/google/sync";
import type { EditScope, EventInput } from "@/lib/calendar-types";
import type { EventRow } from "@/lib/db/schema";
import { validateEvent } from "@/lib/event-validate";
import { splitRule } from "@/lib/recurrence";
import { addMinutes, minutesBetween, wallToFake, fakeToWall, isAllDayString } from "@/lib/time";

type PatchBody = { scope?: EditScope; originalStart?: string; changes: EventInput };

/** Shift a wall time by the same amount another one moved (keeps the type: date vs date-time). */
function shift(value: string, from: string, to: string, allDay: boolean) {
  if (allDay) {
    const days = Math.round(minutesBetween(from.slice(0, 10), to.slice(0, 10)) / 1440);
    const d = wallToFake(value.slice(0, 10));
    d.setUTCDate(d.getUTCDate() + days);
    return fakeToWall(d, true);
  }
  const v = isAllDayString(value) ? `${value}T00:00` : value;
  return addMinutes(v, minutesBetween(from.includes("T") ? from : `${from}T00:00`, to.includes("T") ? to : `${to}T00:00`));
}

/**
 * Edit an event. For an occurrence of a recurring series, `scope` says whether
 * the change applies to this occurrence, this and following, or all of them.
 */
export async function PATCH(request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const { scope = "all", originalStart, changes } = await body<PatchBody>(request);
  const error = validateEvent(changes ?? {});
  if (error) return bad(error);
  const db = await getDb();
  const [row] = await db.select().from(schema.events).where(eq(schema.events.id, id));
  if (!row) return bad("Not found", 404);
  const target = await calendarFor(changes.calendarId);
  if (!target || target.googleReadOnly || (await calendarFor(row.calendarId))?.googleReadOnly) return bad("This calendar can't be edited here");
  after(syncAfterEdit);

  const type = changes.type ?? row.type;
  const fields = {
    calendarId: changes.calendarId,
    type,
    autoDecline: type !== "event" && (changes.autoDecline ?? row.autoDecline),
    title: changes.title.trim(),
    notes: changes.notes || null,
    location: changes.location || null,
    allDay: changes.allDay,
    updatedAt: new Date(),
  };
  const series = !!row.rrule;

  // A one-off event, or an already-edited single occurrence.
  if (!series || (scope === "this" && row.parentId)) {
    const times = { start: changes.start, end: changes.end };
    if (row.parentId && changes.calendarId !== row.calendarId) {
      // One occurrence moved to another calendar becomes an event of its own (the series already skips its date).
      await db.insert(schema.events).values({ ...fields, ...times, googleDirty: 1 });
      await removeOccurrence(row);
      return json({ ok: true });
    }
    await db.update(schema.events).set({ ...fields, ...times, ...unsent, rrule: row.parentId ? null : changes.rrule || null }).where(eq(schema.events.id, id));
    return json({ ok: true });
  }

  const occ = originalStart ?? row.start;

  if (scope === "this") {
    const own = changes.calendarId === row.calendarId ? { parentId: row.id, originalStart: occ, uid: row.uid } : {};
    await db.insert(schema.events).values({ ...fields, ...own, start: changes.start, end: changes.end, googleDirty: 1 });
    await db.update(schema.events).set({ exdates: [...row.exdates, occ], ...unsent }).where(eq(schema.events.id, row.id));
    return json({ ok: true });
  }

  if (scope === "following" && occ !== row.start) {
    const { before, after } = splitRule(row, occ);
    await dropOverridesFrom(row.id, occ);
    await db.update(schema.events).set({ rrule: before, updatedAt: new Date(), ...unsent }).where(eq(schema.events.id, row.id));
    const newRule = changes.rrule === undefined || changes.rrule === row.rrule ? after : changes.rrule;
    await db.insert(schema.events).values({ ...fields, start: changes.start, end: changes.end, rrule: newRule || null, exdates: row.exdates.filter((d) => d > occ), googleDirty: 1 });
    return json({ ok: true });
  }

  // All occurrences: move the series by however much this occurrence moved.
  const start = shift(row.start, occ, changes.start, changes.allDay);
  const duration = minutesBetween(changes.start, changes.end);
  const end = changes.allDay ? fakeToWall(new Date(wallToFake(start).getTime() + duration * 60000), true) : addMinutes(start, duration);
  const moved = occ !== changes.start;
  const edited = await db.select().from(schema.events).where(eq(schema.events.parentId, row.id));
  if (moved) await queueDeletion(edited);
  for (const child of edited) {
    // Occurrences edited on their own stay as they are, but follow the series to its new times and calendar.
    await db
      .update(schema.events)
      .set({
        calendarId: changes.calendarId,
        ...(moved ? { originalStart: shift(child.originalStart!, occ, changes.start, changes.allDay), googleId: null, googleCalendarId: null, googleBase: null, ...unsent } : {}),
      })
      .where(eq(schema.events.id, child.id));
  }
  await db
    .update(schema.events)
    .set({
      ...fields,
      ...unsent,
      start,
      end,
      rrule: changes.rrule || null,
      exdates: moved ? row.exdates.map((d) => shift(d, occ, changes.start, changes.allDay)) : row.exdates,
    })
    .where(eq(schema.events.id, row.id));
  return json({ ok: true });
}

export async function DELETE(request: Request, { params }: RouteCtx) {
  const { id } = await params;
  const url = new URL(request.url);
  const scope = (url.searchParams.get("scope") ?? "all") as EditScope;
  const originalStart = url.searchParams.get("originalStart");
  const db = await getDb();
  const [row] = await db.select().from(schema.events).where(eq(schema.events.id, id));
  if (!row) return json({ ok: true });
  if ((await calendarFor(row.calendarId))?.googleReadOnly) return bad("This calendar can't be edited here");
  after(syncAfterEdit);

  // An edited occurrence: "this" removes just it (the parent already skips that date).
  if (row.parentId && scope === "this") {
    await removeOccurrence(row);
    return json({ ok: true });
  }
  const target = row.parentId ? (await db.select().from(schema.events).where(eq(schema.events.id, row.parentId)))[0] : row;
  if (!target) return json({ ok: true });
  const occ = originalStart ?? row.originalStart ?? target.start;

  if (!target.rrule || scope === "all" || (scope === "following" && occ === target.start)) {
    await queueDeletion([target]);
    await db.delete(schema.events).where(eq(schema.events.id, target.id));
  } else if (scope === "this") {
    await db.update(schema.events).set({ exdates: [...target.exdates, occ], ...unsent }).where(eq(schema.events.id, target.id));
  } else {
    const { before } = splitRule(target, occ);
    await dropOverridesFrom(target.id, occ);
    await db.update(schema.events).set({ rrule: before, ...unsent }).where(eq(schema.events.id, target.id));
  }
  return json({ ok: true });
}

/** Delete an edited occurrence. Its series already skips the date. */
async function removeOccurrence(row: EventRow) {
  const db = await getDb();
  await queueDeletion([row]);
  await db.delete(schema.events).where(eq(schema.events.id, row.id));
  // Google may only know it as a normal occurrence, so check the series too.
  await db.update(schema.events).set(unsent).where(eq(schema.events.id, row.parentId!));
}

/** Remove edited occurrences at or after a split point (the new series replaces them). */
async function dropOverridesFrom(parentId: string, from: string) {
  const db = await getDb();
  const dropped = and(eq(schema.events.parentId, parentId), gte(schema.events.originalStart, from));
  await queueDeletion(await db.select().from(schema.events).where(dropped));
  await db.delete(schema.events).where(dropped);
}
