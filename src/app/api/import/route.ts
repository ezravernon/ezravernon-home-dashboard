import { and, eq, inArray, isNull } from "drizzle-orm";
import { bad, body, json } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import type { ImportedEvent } from "@/lib/ics";

/**
 * POST { calendarId, events } – imports a batch of parsed events. Send series
 * before their edited occurrences (the importer does). Re-importing the same
 * file skips events that are already there (matched by UID).
 */
export async function POST(request: Request) {
  const { calendarId, events } = await body<{ calendarId?: string; events?: ImportedEvent[] }>(request);
  if (!calendarId || !Array.isArray(events)) return bad("calendarId and events are required");
  if (events.length > 1000) return bad("Send at most 1000 events at a time");
  const db = await getDb();
  const [cal] = await db.select().from(schema.calendars).where(eq(schema.calendars.id, calendarId));
  if (!cal) return bad("Calendar not found", 404);

  const uids = [...new Set(events.map((e) => e.uid))];
  const existing = uids.length
    ? await db
        .select({ id: schema.events.id, uid: schema.events.uid, parentId: schema.events.parentId, originalStart: schema.events.originalStart })
        .from(schema.events)
        .where(and(eq(schema.events.calendarId, calendarId), inArray(schema.events.uid, uids)))
    : [];
  const seriesByUid = new Map(existing.filter((e) => !e.parentId).map((e) => [e.uid!, e.id]));
  const overrideKeys = new Set(existing.filter((e) => e.parentId).map((e) => `${e.uid}|${e.originalStart}`));

  const masters = events.filter((e) => !e.recurrenceId && !seriesByUid.has(e.uid));
  let imported = 0;
  for (let i = 0; i < masters.length; i += 200) {
    const chunk = masters.slice(i, i + 200);
    const rows = await db
      .insert(schema.events)
      .values(
        chunk.map((e) => ({
          calendarId,
          uid: e.uid,
          title: e.title,
          notes: e.notes,
          location: e.location,
          allDay: e.allDay,
          start: e.start,
          end: e.end,
          rrule: e.rrule,
          exdates: e.exdates,
        })),
      )
      .returning({ id: schema.events.id, uid: schema.events.uid });
    for (const r of rows) seriesByUid.set(r.uid!, r.id);
    imported += rows.length;
  }

  // Edited occurrences: attach to their series and make the series skip that date.
  let skipped = events.length - masters.length;
  const overrides = events.filter((e) => e.recurrenceId && !overrideKeys.has(`${e.uid}|${e.recurrenceId}`));
  skipped -= overrides.length;
  const exdatesToAdd = new Map<string, string[]>();
  const overrideRows = [];
  for (const e of overrides) {
    const parentId = seriesByUid.get(e.uid);
    if (!parentId) {
      skipped++;
      continue;
    }
    overrideRows.push({
      calendarId, uid: e.uid, title: e.title, notes: e.notes, location: e.location,
      allDay: e.allDay, start: e.start, end: e.end, parentId, originalStart: e.recurrenceId,
    });
    exdatesToAdd.set(parentId, [...(exdatesToAdd.get(parentId) ?? []), e.recurrenceId!]);
  }
  for (let i = 0; i < overrideRows.length; i += 200) {
    await db.insert(schema.events).values(overrideRows.slice(i, i + 200));
    imported += Math.min(200, overrideRows.length - i);
  }
  if (exdatesToAdd.size) {
    const parents = await db
      .select({ id: schema.events.id, exdates: schema.events.exdates })
      .from(schema.events)
      .where(and(inArray(schema.events.id, [...exdatesToAdd.keys()]), isNull(schema.events.parentId)));
    for (const p of parents) {
      const next = [...new Set([...p.exdates, ...exdatesToAdd.get(p.id)!])];
      await db.update(schema.events).set({ exdates: next }).where(eq(schema.events.id, p.id));
    }
  }
  return json({ imported, skipped });
}
