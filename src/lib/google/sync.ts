import "server-only";
import { and, eq, gt, inArray, isNotNull, isNull, like, lt, or, sql } from "drizzle-orm";
import { getDb, kvGet, kvSet, schema } from "../db";
import type { Calendar, EventRow, SyncFields } from "../db/schema";
import { occurrences } from "../recurrence";
import { addDays, addMinutes, isAllDayString, toWall, todayWall, wallToInstant } from "../time";
import { GoogleError, SignInExpired, connection, google } from "./client";
import { fieldsOf, fromGoogle, googleTimeToWall, inviteResponse, sameTiming, toGoogle, type GoogleEvent } from "./convert";

/**
 * Two-way sync with Google Calendar.
 *
 * Each round: read Google's changes, decline invitations that overlap focus or
 * out-of-office time, then send the dashboard's changes. `googleBase` on an
 * event is the last version both sides agreed on, so edits on both sides merge
 * field by field; if the same field changed on both, the dashboard's wins.
 */

const { events, calendars, googleDeletions, kv } = schema;
const LOCK = "google:lock";
const STATUS = "google:status";

export type SyncStatus = {
  lastSync: number | null;
  error: string | null;
  /** Changes Google refused, newest first. */
  problems: string[];
};

const NO_STATUS: SyncStatus = { lastSync: null, error: null, problems: [] };
export const syncStatus = async () => ({ ...NO_STATUS, ...(await kvGet<SyncStatus>(STATUS)) });

class Round {
  changed = false;
  problems: string[] = [];
}

const eventsPath = (calendarId: string, eventId?: string) =>
  `/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`;

function chunks<T>(list: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}

/** Run one round. Returns null if it isn't connected, another round is running, or one just ran. */
export async function syncNow({ minAgeMs = 0 } = {}): Promise<{ changed: boolean } | null> {
  if ((await connection()) !== "connected") return null;
  const previous = await syncStatus();
  if (previous.lastSync && Date.now() - previous.lastSync < minAgeMs) return null;
  if (!(await takeLock())) return null;

  const round = new Round();
  let error: string | null = null;
  try {
    const db = await getDb();
    const linked = await db.select().from(calendars).where(isNotNull(calendars.googleId));
    for (const cal of linked) await pull(cal, round);
    await declineOverlaps(round);
    await push(round);
  } catch (e) {
    error = e instanceof SignInExpired ? e.message : `Google sync stopped: ${(e as Error).message}`;
  } finally {
    await kvSet<SyncStatus>(STATUS, {
      lastSync: error ? previous.lastSync : Date.now(),
      error,
      problems: [...round.problems, ...previous.problems].slice(0, 5),
    });
    await (await getDb()).delete(kv).where(eq(kv.key, LOCK));
  }
  return { changed: round.changed };
}

/** One round at a time, across devices. A lock left by a crashed round expires. */
async function takeLock() {
  const db = await getDb();
  const rows = await db
    .insert(kv)
    .values({ key: LOCK, value: true })
    .onConflictDoUpdate({ target: kv.key, set: { updatedAt: new Date() }, setWhere: lt(kv.updatedAt, new Date(Date.now() - 6 * 60_000)) })
    .returning({ key: kv.key });
  return rows.length > 0;
}

/** Send an edit right after it's saved, waiting briefly if a round is already running. */
export async function syncAfterEdit() {
  for (let i = 0; i < 4; i++) {
    if ((await connection()) !== "connected") return;
    if (await syncNow()) return;
    await new Promise((r) => setTimeout(r, 3000));
  }
}

/* ------------------------------------------------------------------------ */
/* Google -> dashboard                                                        */
/* ------------------------------------------------------------------------ */

async function listChanges(cal: Calendar): Promise<{ items: GoogleEvent[]; token: string | null; full: boolean }> {
  const read = async (syncToken: string | null) => {
    const items: GoogleEvent[] = [];
    let pageToken: string | undefined;
    for (;;) {
      const page = await google<{ items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string }>(eventsPath(cal.googleId!), {
        query: { maxResults: "2500", ...(syncToken ? { syncToken } : {}), ...(pageToken ? { pageToken } : {}) },
      });
      items.push(...(page.items ?? []));
      if (!page.nextPageToken) return { items, token: page.nextSyncToken ?? null, full: !syncToken };
      pageToken = page.nextPageToken;
    }
  };
  if (!cal.googleSyncToken) return read(null);
  try {
    return await read(cal.googleSyncToken);
  } catch (e) {
    // The token expired: read everything again.
    if (e instanceof GoogleError && e.status === 410) return read(null);
    throw e;
  }
}

async function pull(cal: Calendar, round: Round) {
  const db = await getDb();
  const gcal = cal.googleId!;
  const { items, token, full } = await listChanges(cal);
  // Events just deleted on the dashboard may still show up here until Google is told.
  const deleting = new Set((await db.select().from(googleDeletions).where(eq(googleDeletions.googleCalendarId, gcal))).map((d) => d.googleId));
  const relevant = items.filter((e) => e.eventType !== "workingLocation" && !deleting.has(e.id) && !deleting.has(e.recurringEventId ?? ""));

  // Load every row these changes can touch.
  const rows = new Map<string, EventRow>();
  const load = async (list: Promise<EventRow[]>) => {
    for (const r of await list) rows.set(r.id, r);
  };
  if (full) await load(db.select().from(events).where(eq(events.googleCalendarId, gcal)));
  const ids = [...new Set(relevant.flatMap((e) => (e.recurringEventId ? [e.id, e.recurringEventId] : [e.id])))];
  if (!full) for (const c of chunks(ids, 500)) await load(db.select().from(events).where(and(eq(events.googleCalendarId, gcal), inArray(events.googleId, c))));
  const uids = [...new Set(relevant.filter((e) => e.iCalUID && !e.recurringEventId).map((e) => e.iCalUID!))];
  for (const c of chunks(uids, 500)) await load(db.select().from(events).where(and(isNull(events.googleId), isNull(events.parentId), inArray(events.uid, c))));
  const parentIds = [...rows.values()].filter((r) => r.rrule).map((r) => r.id);
  for (const c of chunks(parentIds, 500)) await load(db.select().from(events).where(inArray(events.parentId, c)));
  const contactBirthdays = relevant.some((e) => e.eventType === "birthday")
    ? await db.select().from(events).where(and(like(events.uid, "bday-%"), isNull(events.googleId)))
    : [];

  const byGoogle = new Map([...rows.values()].filter((r) => r.googleId && r.googleCalendarId === gcal).map((r) => [r.googleId!, r]));
  const unlinked = new Map<string, EventRow[]>();
  for (const r of rows.values()) if (!r.googleId && !r.parentId && r.uid) unlinked.set(r.uid, [...(unlinked.get(r.uid) ?? []), r]);
  const children = new Map<string, EventRow>();
  for (const r of rows.values()) if (r.parentId) children.set(`${r.parentId}|${r.originalStart}`, r);

  /** Save Google's version onto a row, keeping dashboard edits that haven't been sent yet. */
  const merge = async (row: EventRow, e: GoogleEvent, link: Partial<EventRow>) => {
    const remote = fromGoogle(e);
    let current = row;
    for (let attempt = 0; attempt < 4; attempt++) {
      const merged = mergeFields(current, remote, e.updated);
      const update = { ...merged.fields, ...link, googleBase: merged.base, googleDirty: merged.dirty, response: inviteResponse(e) };
      if (!differs(current, update)) return;
      const saved = await db
        .update(events)
        .set({ ...update, updatedAt: new Date() })
        .where(and(eq(events.id, row.id), eq(events.googleDirty, current.googleDirty)))
        .returning();
      if (saved.length) {
        round.changed = true;
        byGoogle.set(e.id, saved[0]);
        rows.set(row.id, saved[0]);
        return;
      }
      // Edited on the dashboard in the meantime: merge again with the newer version.
      const [fresh] = await db.select().from(events).where(eq(events.id, row.id));
      if (!fresh) return;
      current = fresh;
    }
  };

  const inserts: GoogleEvent[] = [];
  const updates: Array<() => Promise<void>> = [];
  const removed: string[] = [];
  const isOccurrence = (e: GoogleEvent) => !!e.recurringEventId;

  for (const e of relevant.filter((x) => !isOccurrence(x))) {
    const known = byGoogle.get(e.id);
    if (e.status === "cancelled") {
      if (known) removed.push(known.id);
      continue;
    }
    if (known) {
      updates.push(() => merge(known, e, { uid: e.iCalUID ?? known.uid }));
      continue;
    }
    const candidates = unlinked.get(e.iCalUID ?? "") ?? [];
    const match = candidates.find((r) => r.calendarId === cal.id) ?? candidates[0];
    if (match) {
      // Imported from the Google export earlier: link it instead of adding a copy.
      unlinked.set(e.iCalUID!, candidates.filter((r) => r !== match));
      byGoogle.set(e.id, match);
      updates.push(() => merge(match, e, { calendarId: cal.id, googleId: e.id, googleCalendarId: gcal }));
    } else if (!(e.eventType === "birthday" && contactBirthdays.some((b) => sameBirthday(b, e)))) inserts.push(e);
  }
  for (const c of chunks(updates, 10)) await Promise.all(c.map((run) => run()));

  const insertRows = async (list: Array<{ e: GoogleEvent; parentId?: string; originalStart?: string }>) => {
    for (const c of chunks(list, 200)) {
      const saved = await db
        .insert(events)
        .values(
          c.map(({ e, ...link }) => {
            const f = fromGoogle(e);
            return { ...f, ...link, calendarId: cal.id, uid: e.iCalUID, googleId: e.id, googleCalendarId: gcal, googleBase: f, response: inviteResponse(e) };
          }),
        )
        .onConflictDoNothing()
        .returning();
      for (const r of saved) {
        rows.set(r.id, r);
        byGoogle.set(r.googleId!, r);
      }
      round.changed ||= saved.length > 0;
    }
  };
  await insertRows(inserts.map((e) => ({ e })));

  // Changed and cancelled occurrences of repeating events. The series skips those dates.
  const skipDates = new Map<string, Set<string>>();
  const newOccurrences: Array<{ e: GoogleEvent; parentId?: string; originalStart?: string }> = [];
  const occurrenceUpdates: Array<() => Promise<void>> = [];
  for (const e of relevant.filter(isOccurrence)) {
    const known = byGoogle.get(e.id);
    const series = byGoogle.get(e.recurringEventId!);
    const originalStart = e.originalStartTime ? googleTimeToWall(e.originalStartTime) : undefined;
    const child = known ?? (series && children.get(`${series.id}|${originalStart}`));
    if (series && originalStart) skipDates.set(series.id, (skipDates.get(series.id) ?? new Set()).add(originalStart));
    if (e.status === "cancelled") {
      if (child) removed.push(child.id);
    } else if (child) {
      occurrenceUpdates.push(() => merge(child, e, { googleId: e.id, googleCalendarId: gcal, ...(series ? { calendarId: series.calendarId } : {}) }));
    } else {
      // Invited to one occurrence only: there's no series here, so it stands alone.
      newOccurrences.push(series ? { e, parentId: series.id, originalStart } : { e });
    }
  }
  for (const c of chunks(occurrenceUpdates, 10)) await Promise.all(c.map((run) => run()));
  await insertRows(newOccurrences);

  if (full) await reconcile(cal, new Set(relevant.filter((e) => e.status !== "cancelled").map((e) => e.id)), [...rows.values()], removed, round);
  for (const c of chunks(removed, 500)) {
    await db.delete(events).where(inArray(events.id, c));
    round.changed = true;
  }
  for (const [id, dates] of skipDates) {
    if (!removed.includes(id)) await skip(id, [...dates], round);
  }
  if (full) await queueUnsent(cal);
  await db.update(calendars).set({ googleSyncToken: token }).where(eq(calendars.id, cal.id));
}

/** After reading a whole calendar: events that were in sync but are no longer in Google were deleted there. */
async function reconcile(cal: Calendar, seen: Set<string>, rows: EventRow[], removed: string[], round: Round) {
  const db = await getDb();
  const missing = rows.filter((r) => r.googleCalendarId === cal.googleId && r.googleId && !seen.has(r.googleId) && !removed.includes(r.id));
  for (const r of missing) {
    if (r.googleDirty) {
      // It has edits Google never got, so keep it and add it again.
      await db.update(events).set({ googleId: null, googleCalendarId: null, googleBase: null }).where(eq(events.id, r.id));
      continue;
    }
    removed.push(r.id);
    if (r.parentId && r.originalStart) {
      // The occurrence went back to normal, so the series shows it again.
      const [series] = await db.select().from(events).where(eq(events.id, r.parentId));
      if (!series) continue;
      const without = (list: string[]) => list.filter((d) => d !== r.originalStart);
      await db
        .update(events)
        .set({ exdates: without(series.exdates), googleBase: series.googleBase && { ...series.googleBase, exdates: without(series.googleBase.exdates) } })
        .where(eq(events.id, series.id));
      round.changed = true;
    }
  }
}

/** Make a series skip dates that Google already treats as changed or cancelled. */
async function skip(id: string, dates: string[], round: Round) {
  const db = await getDb();
  const [series] = await db.select().from(events).where(eq(events.id, id));
  if (!series) return;
  const exdates = [...new Set([...series.exdates, ...dates])];
  const agreed = [...new Set([...(series.googleBase?.exdates ?? []), ...dates])];
  if (exdates.length !== series.exdates.length) round.changed = true;
  else if (agreed.length === series.googleBase?.exdates.length) return;
  await db
    .update(events)
    .set({ exdates, googleBase: { ...(series.googleBase ?? fieldsOf(series)), exdates: agreed } })
    .where(eq(events.id, id));
}

/** After the first sync of a calendar: send what only the dashboard has. */
async function queueUnsent(cal: Calendar) {
  if (cal.googleReadOnly) return;
  const db = await getDb();
  const rows = await db.select().from(events).where(eq(events.calendarId, cal.id));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const unsent = rows.filter((r) => {
    if (r.googleDirty) return false;
    if (r.googleId) return r.exdates.some((d) => !r.googleBase?.exdates.includes(d));
    // Imported events that Google no longer has stay here, but aren't put back in Google.
    return r.parentId ? !!byId.get(r.parentId)?.googleId : !r.uid;
  });
  for (const c of chunks(unsent, 500)) await db.update(events).set({ googleDirty: 1 }).where(inArray(events.id, c.map((r) => r.id)));
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

/** Three-way merge of a row with Google's version. */
export function mergeFields(row: EventRow, remote: SyncFields, remoteUpdated?: string) {
  const local = fieldsOf(row);
  // Google doesn't list occurrences cancelled one by one in EXDATE, so remember those we know of.
  const base = { ...remote, exdates: union(row.googleBase?.exdates ?? [], remote.exdates) };
  const exdates = union(row.exdates, base.exdates);

  if (!row.googleBase) {
    // First link of an imported event: whichever side was edited last wins.
    const editedHere = row.updatedAt.getTime() - row.createdAt.getTime() > 1000 && row.updatedAt.toISOString() > (remoteUpdated ?? "");
    const fields = { ...(editedHere ? local : remote), exdates };
    return { fields, base, dirty: editedHere ? Math.max(1, row.googleDirty) : 0 };
  }
  if (!row.googleDirty) return { fields: { ...remote, exdates }, base, dirty: 0 };

  const was = row.googleBase;
  const pick = <K extends keyof SyncFields>(k: K) => (local[k] === was[k] ? remote[k] : local[k]);
  const time = sameTiming(local, was) ? remote : local;
  const fields: SyncFields = {
    type: pick("type"),
    title: pick("title"),
    notes: pick("notes"),
    location: pick("location"),
    allDay: time.allDay,
    start: time.start,
    end: time.end,
    rrule: time.rrule,
    exdates,
  };
  return { fields, base, dirty: row.googleDirty };
}

function differs(row: EventRow, update: Partial<EventRow>) {
  // Key order can differ after a round trip through the database.
  const canonical = (v: unknown): unknown =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)) : v;
  return Object.entries(update).some(([k, v]) => JSON.stringify(canonical(v)) !== JSON.stringify(canonical(row[k as keyof EventRow])));
}

/** Birthdays already imported from contacts shouldn't appear twice. */
function sameBirthday(row: EventRow, e: GoogleEvent) {
  const name = row.title.replace("🎂", "").trim().toLowerCase();
  return !!name && row.start.slice(5) === e.start?.date?.slice(5) && !!e.summary?.toLowerCase().includes(name);
}

/* ------------------------------------------------------------------------ */
/* Dashboard -> Google                                                        */
/* ------------------------------------------------------------------------ */

async function push(round: Round) {
  const db = await getDb();
  for (const d of await db.select().from(googleDeletions)) {
    await attempt(round, "delete an event", () => remove(d.googleCalendarId, d.googleId));
    await db.delete(googleDeletions).where(eq(googleDeletions.id, d.id));
  }
  const waiting = await db
    .select({ row: events, target: calendars.googleId, readOnly: calendars.googleReadOnly })
    .from(events)
    .innerJoin(calendars, eq(events.calendarId, calendars.id))
    .where(and(gt(events.googleDirty, 0), or(isNotNull(calendars.googleId), isNotNull(events.googleId))));
  const mine = waiting.filter((w) => !w.readOnly);
  for (const { row, target } of mine.filter((w) => !w.row.parentId)) {
    await attempt(round, `save “${row.title}”`, () => pushEvent(row, target), row);
  }
  for (const { row } of mine.filter((w) => w.row.parentId)) {
    await attempt(round, `save “${row.title}”`, () => pushOccurrence(row), row);
  }
}

/** Run one change. A refusal is noted and not retried; an outage stops the round so it's tried again. */
async function attempt(round: Round, what: string, run: () => Promise<void>, row?: EventRow) {
  try {
    await run();
  } catch (e) {
    if (!(e instanceof GoogleError) || e.temporary || e.status === 401) throw e;
    round.problems.unshift(`Google didn't ${what}: ${e.message}`);
    if (row) await markSent(row, {});
  }
}

/** Clears the "not sent" mark, unless the event was edited again meanwhile. */
async function markSent(row: EventRow, saved: Partial<EventRow>) {
  const db = await getDb();
  if (Object.keys(saved).length) await db.update(events).set(saved).where(eq(events.id, row.id));
  await db.update(events).set({ googleDirty: 0 }).where(and(eq(events.id, row.id), eq(events.googleDirty, row.googleDirty)));
}

// Guests hear about changes, as they do when an event is edited in Google Calendar itself.
const NOTIFY = { sendUpdates: "all" };

async function remove(calendarId: string, eventId: string) {
  try {
    await google(eventsPath(calendarId, eventId), { method: "DELETE", query: NOTIFY });
  } catch (e) {
    if (!(e instanceof GoogleError && e.gone)) throw e;
  }
}

async function pushEvent(row: EventRow, target: string | null) {
  const db = await getDb();
  const fields = fieldsOf(row);

  if (row.googleId && row.googleCalendarId !== target) {
    if (!target) {
      // Moved to a calendar that doesn't sync.
      await remove(row.googleCalendarId!, row.googleId);
      await db.update(events).set({ googleId: null, googleCalendarId: null, googleBase: null }).where(eq(events.parentId, row.id));
      return markSent(row, { googleId: null, googleCalendarId: null, googleBase: null, response: null });
    }
    await google(`${eventsPath(row.googleCalendarId!, row.googleId)}/move`, { method: "POST", query: { destination: target, ...NOTIFY } });
    await db.update(events).set({ googleCalendarId: target }).where(and(isNotNull(events.googleId), or(eq(events.id, row.id), eq(events.parentId, row.id))));
  }

  if (!row.googleId) {
    // Occurrences edited on their own are sent separately, after the series.
    const separate = await db.select({ at: events.originalStart }).from(events).where(eq(events.parentId, row.id));
    const exdates = fields.exdates.filter((d) => !separate.some((s) => s.at === d));
    // An ID made from ours means a retry can't create the event twice.
    const id = row.id.replaceAll("-", "");
    const body = { ...toGoogle({ ...fields, exdates }), status: "confirmed" };
    let saved: GoogleEvent;
    try {
      saved = await google<GoogleEvent>(eventsPath(target!), { method: "POST", body: { id, ...body }, query: NOTIFY });
    } catch (e) {
      if (!(e instanceof GoogleError && e.status === 409)) throw e;
      saved = await google<GoogleEvent>(eventsPath(target!, id), { method: "PATCH", body, query: NOTIFY });
    }
    return markSent(row, { googleId: saved.id, googleCalendarId: target, uid: saved.iCalUID ?? row.uid, googleBase: { ...fields, exdates } });
  }

  const base = row.googleBase!;
  const separate = await db.select().from(events).where(eq(events.parentId, row.id));
  const edited = new Set(separate.map((c) => c.originalStart));
  const exdates = fields.exdates.filter((d) => !edited.has(d) || base.exdates.includes(d));
  const patch = toGoogle({ ...fields, exdates: fields.exdates.filter((d) => !edited.has(d)) }, base);
  if (Object.keys(patch).length) await google(eventsPath(target!, row.googleId), { method: "PATCH", body: patch, query: NOTIFY });
  // Dates deleted one by one. (New times above already carried the full list.)
  if (!patch.recurrence) {
    for (const date of exdates.filter((d) => !base.exdates.includes(d))) {
      const occurrence = await findOccurrence(target!, row.googleId, date);
      if (occurrence && occurrence.status !== "cancelled") await remove(target!, occurrence.id);
    }
  }
  return markSent(row, { googleBase: { ...fields, exdates } });
}

async function pushOccurrence(row: EventRow) {
  const db = await getDb();
  const [series] = await db.select().from(events).where(eq(events.id, row.parentId!));
  if (!series?.googleId || !series.googleCalendarId) return;
  const calendarId = series.googleCalendarId;
  const fields = fieldsOf(row);
  let id = row.googleId;
  if (id) {
    const patch = toGoogle(fields, row.googleBase, true);
    if (Object.keys(patch).length) await google(eventsPath(calendarId, id), { method: "PATCH", body: patch, query: NOTIFY });
  } else {
    const occurrence = await findOccurrence(calendarId, series.googleId, row.originalStart!);
    if (!occurrence) throw new GoogleError(404, "notFound", "that occurrence isn't in Google");
    id = occurrence.id;
    await google(eventsPath(calendarId, id), { method: "PATCH", body: { ...toGoogle(fields, fromGoogle(occurrence), true), status: "confirmed" }, query: NOTIFY });
    if (series.googleBase) {
      await db
        .update(events)
        .set({ googleBase: { ...series.googleBase, exdates: union(series.googleBase.exdates, [row.originalStart!]) } })
        .where(eq(events.id, series.id));
    }
  }
  return markSent(row, { googleId: id, googleCalendarId: calendarId, googleBase: fields });
}

/** Google's entry for one occurrence of a series, by the time the series gives it. */
async function findOccurrence(calendarId: string, seriesId: string, originalStart: string) {
  const midnight = `${originalStart.slice(0, 10)}T00:00`;
  const { items = [] } = await google<{ items?: GoogleEvent[] }>(`${eventsPath(calendarId, seriesId)}/instances`, {
    query: {
      timeMin: wallToInstant(addMinutes(midnight, -1440)).toISOString(),
      timeMax: wallToInstant(addMinutes(midnight, 2 * 1440)).toISOString(),
      showDeleted: "true",
      maxResults: "250",
    },
  });
  return items.find((e) => e.originalStartTime && googleTimeToWall(e.originalStartTime) === originalStart);
}

/* ------------------------------------------------------------------------ */
/* Auto-decline                                                               */
/* ------------------------------------------------------------------------ */

const DECLINE_DAYS = 180;
/** Keeps one round short; the rest follow in the next. */
const DECLINE_LIMIT = 20;

type Span = { row: EventRow; start: string; end: string };

/** Unanswered invitations that overlap focus or out-of-office time marked "decline". */
export function overlappingInvites(blocks: EventRow[], invites: EventRow[], now: string): Array<Span & { block: EventRow }> {
  const today = now.slice(0, 10);
  const until = addDays(today, DECLINE_DAYS);
  const timed = (s: string) => (isAllDayString(s) ? `${s}T00:00` : s);
  const spans = (row: EventRow): Span[] => occurrences(row, today, until).map((o) => ({ row, ...o }));
  const busy = blocks.flatMap(spans).filter((b) => timed(b.end) > now);
  return invites.flatMap(spans).flatMap((i) => {
    if (timed(i.end) <= now) return [];
    // An all-day invitation doesn't interrupt focus time.
    const hit = busy.find((b) => !(i.row.allDay && b.row.type === "focus") && timed(b.start) < timed(i.end) && timed(b.end) > timed(i.start));
    return hit ? [{ ...i, block: hit.row }] : [];
  });
}

async function declineOverlaps(round: Round) {
  const db = await getDb();
  const linked = and(isNotNull(calendars.googleId), eq(calendars.googleReadOnly, false));
  const blocks = await db.select({ row: events }).from(events).innerJoin(calendars, eq(events.calendarId, calendars.id)).where(and(linked, eq(events.autoDecline, true)));
  if (!blocks.length) return;
  const invites = await db
    .select({ row: events })
    .from(events)
    .innerJoin(calendars, eq(events.calendarId, calendars.id))
    .where(and(linked, eq(events.response, "needsAction"), isNotNull(events.googleId), or(isNotNull(events.rrule), gt(events.end, todayWall()))));
  const hits = overlappingInvites(blocks.map((b) => b.row), invites.map((i) => i.row), toWall());
  for (const { row, start, block } of hits.slice(0, DECLINE_LIMIT)) {
    await attempt(round, `decline “${row.title}”`, async () => {
      const calendarId = row.googleCalendarId!;
      // Only the overlapping occurrence of a repeating invitation is declined.
      const id = row.rrule ? (await findOccurrence(calendarId, row.googleId!, start))?.id : row.googleId!;
      if (!id) return;
      const event = await google<GoogleEvent>(eventsPath(calendarId, id));
      const me = event.attendees?.find((a) => a.self);
      if (event.status === "cancelled" || me?.responseStatus !== "needsAction") return;
      const answer = { ...me, responseStatus: "declined" as const, comment: block.type === "ooo" ? "Declined automatically: out of office." : "Declined automatically: focus time." };
      const attendees = event.attendeesOmitted ? [answer] : event.attendees!.map((a) => (a.self ? answer : a));
      await google(eventsPath(calendarId, id), {
        method: "PATCH",
        body: { attendees, ...(event.attendeesOmitted ? { attendeesOmitted: true } : {}) },
        query: NOTIFY,
      });
      if (!row.rrule) await db.update(events).set({ response: "declined" }).where(eq(events.id, row.id));
      round.changed = true;
    });
  }
}

/* ------------------------------------------------------------------------ */
/* Called when events are edited, and from Settings                           */
/* ------------------------------------------------------------------------ */

/** Set on every edited row so the next round sends it. */
export const unsent = { googleDirty: sql`${events.googleDirty} + 1` };

/** Remember to delete these in Google. Call before deleting the rows. */
export async function queueDeletion(rows: EventRow[]) {
  const values = rows.filter((r) => r.googleId && r.googleCalendarId).map((r) => ({ googleCalendarId: r.googleCalendarId!, googleId: r.googleId! }));
  if (values.length) await (await getDb()).insert(googleDeletions).values(values);
}

/** Stop syncing a calendar. Its events stay on both sides. */
export async function unlinkCalendar(cal: Calendar) {
  const db = await getDb();
  await db.update(calendars).set({ googleId: null, googlePrimary: false, googleReadOnly: false, googleSyncToken: null }).where(eq(calendars.id, cal.id));
  await db
    .update(events)
    .set({ googleId: null, googleCalendarId: null, googleBase: null, googleDirty: 0 })
    .where(or(eq(events.calendarId, cal.id), eq(events.googleCalendarId, cal.googleId!)));
}
