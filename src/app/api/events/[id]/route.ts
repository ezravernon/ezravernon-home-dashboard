import { and, eq, gte } from "drizzle-orm";
import { bad, body, json, type RouteCtx } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import type { EditScope, EventInput } from "@/lib/calendar-types";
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

  const fields = {
    calendarId: changes.calendarId,
    type: changes.type ?? row.type,
    title: changes.title.trim(),
    notes: changes.notes || null,
    location: changes.location || null,
    allDay: changes.allDay,
    updatedAt: new Date(),
  };
  const series = !!row.rrule;

  // A one-off event, or an already-edited single occurrence.
  if (!series || (scope === "this" && row.parentId)) {
    await db.update(schema.events).set({ ...fields, start: changes.start, end: changes.end, rrule: row.parentId ? null : changes.rrule || null }).where(eq(schema.events.id, id));
    return json({ ok: true });
  }

  const occ = originalStart ?? row.start;

  if (scope === "this") {
    await db.insert(schema.events).values({ ...fields, start: changes.start, end: changes.end, parentId: row.id, originalStart: occ, uid: row.uid });
    await db.update(schema.events).set({ exdates: [...row.exdates, occ] }).where(eq(schema.events.id, row.id));
    return json({ ok: true });
  }

  if (scope === "following" && occ !== row.start) {
    const { before, after } = splitRule(row, occ);
    await dropOverridesFrom(row.id, occ);
    await db.update(schema.events).set({ rrule: before, updatedAt: new Date() }).where(eq(schema.events.id, row.id));
    const newRule = changes.rrule === undefined || changes.rrule === row.rrule ? after : changes.rrule;
    await db.insert(schema.events).values({ ...fields, start: changes.start, end: changes.end, rrule: newRule || null, exdates: row.exdates.filter((d) => d > occ) });
    return json({ ok: true });
  }

  // All occurrences: move the series by however much this occurrence moved.
  const start = shift(row.start, occ, changes.start, changes.allDay);
  const duration = minutesBetween(changes.start, changes.end);
  const end = changes.allDay ? fakeToWall(new Date(wallToFake(start).getTime() + duration * 60000), true) : addMinutes(start, duration);
  const moved = occ !== changes.start;
  await db
    .update(schema.events)
    .set({
      ...fields,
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

  // An edited occurrence: "this" removes just it (the parent already skips that date).
  if (row.parentId && scope === "this") {
    await db.delete(schema.events).where(eq(schema.events.id, id));
    return json({ ok: true });
  }
  const target = row.parentId ? (await db.select().from(schema.events).where(eq(schema.events.id, row.parentId)))[0] : row;
  if (!target) return json({ ok: true });
  const occ = originalStart ?? row.originalStart ?? target.start;

  if (!target.rrule || scope === "all" || (scope === "following" && occ === target.start)) {
    await db.delete(schema.events).where(eq(schema.events.id, target.id));
  } else if (scope === "this") {
    await db.update(schema.events).set({ exdates: [...target.exdates, occ] }).where(eq(schema.events.id, target.id));
  } else {
    const { before } = splitRule(target, occ);
    await dropOverridesFrom(target.id, occ);
    await db.update(schema.events).set({ rrule: before }).where(eq(schema.events.id, target.id));
  }
  return json({ ok: true });
}

/** Remove edited occurrences at or after a split point (the new series replaces them). */
async function dropOverridesFrom(parentId: string, from: string) {
  const db = await getDb();
  await db.delete(schema.events).where(and(eq(schema.events.parentId, parentId), gte(schema.events.originalStart, from)));
}
