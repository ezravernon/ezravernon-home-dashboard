import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { EventRow } from "@/lib/db/schema";
import type { GoogleEvent } from "@/lib/google/convert";
import { FakeGoogle } from "./helpers/fake-google";

// Route handlers schedule the sync with after(); here the tests run it themselves.
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));

process.env.PGLITE_DIR = ":memory:";
const { getDb, kvSet, schema } = await import("@/lib/db");
const { overlappingInvites, syncNow, syncStatus, unlinkCalendar } = await import("@/lib/google/sync");
const eventsRoute = await import("@/app/api/events/route");
const eventRoute = await import("@/app/api/events/[id]/route");
const importRoute = await import("@/app/api/import/route");
const { instancesBetween } = await import("@/lib/calendar-server");

const db = await getDb();
let google: FakeGoogle;
let calendarId: string;

const G = "me@gmail.com";
const req = (method: string, body?: unknown, query = "") => new Request(`http://x/api${query}`, { method, body: body ? JSON.stringify(body) : undefined });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const at = (wall: string) => ({ dateTime: `${wall}:00-07:00`, timeZone: "America/Vancouver" });
const rows = () => db.select().from(schema.events);
const row = async (title: string) => (await rows()).find((r) => r.title === title)!;
const sync = async () => {
  await syncNow();
  expect((await syncStatus()).error).toBeNull();
};
const input = (over: object = {}) => ({ calendarId, title: "Dentist", allDay: false, start: "2027-03-01T09:00", end: "2027-03-01T10:00", ...over });
const create = async (over: object = {}) => (await (await eventsRoute.POST(req("POST", input(over)))).json()) as EventRow;
const edit = (id: string, body: object) => eventRoute.PATCH(req("PATCH", body), params(id));
const del = (id: string, query = "") => eventRoute.DELETE(req("DELETE", undefined, query), params(id));
const starts = async (from: string, to: string) => (await instancesBetween(from, to, [calendarId])).map((i) => i.start);

beforeEach(async () => {
  for (const t of [schema.events, schema.googleDeletions, schema.calendars, schema.kv]) await db.delete(t);
  google = new FakeGoogle();
  vi.stubGlobal("fetch", google.fetch);
  await kvSet("google:tokens", { accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 3600_000 });
  const [cal] = await db.insert(schema.calendars).values({ name: "Me", color: "#112233", googleId: G }).returning();
  calendarId = cal.id;
});
afterEach(() => vi.unstubAllGlobals());

describe("from Google", () => {
  it("adds, updates and deletes events, and settles", async () => {
    google.put(G, { id: "aaaaa", summary: "Lunch", description: "Bring <b>cake</b><br>and tea", start: at("2027-03-01T12:00"), end: at("2027-03-01T13:00") });
    await sync();
    expect(await row("Lunch")).toMatchObject({ start: "2027-03-01T12:00", notes: "Bring cake\nand tea", googleDirty: 0 });
    google.put(G, { id: "aaaaa", start: at("2027-03-01T12:30") });
    await sync();
    expect((await row("Lunch")).start).toBe("2027-03-01T12:30");
    expect((await syncNow())?.changed).toBe(false);
    google.put(G, { id: "aaaaa", status: "cancelled" });
    await sync();
    expect(await rows()).toHaveLength(0);
    expect(google.writes).toEqual([]);
  });

  it("follows changed and cancelled occurrences of a series", async () => {
    google.put(G, { id: "serie", summary: "Yoga", start: at("2027-03-01T18:00"), end: at("2027-03-01T19:00"), recurrence: ["RRULE:FREQ=WEEKLY;UNTIL=20270323T065959Z"] });
    google.put(G, { id: "serie_1", recurringEventId: "serie", originalStartTime: at("2027-03-08T18:00"), summary: "Yoga late", start: at("2027-03-08T20:00"), end: at("2027-03-08T21:00") });
    google.put(G, { id: "serie_2", recurringEventId: "serie", originalStartTime: at("2027-03-15T18:00"), status: "cancelled" });
    await sync();
    expect(await starts("2027-03-01", "2027-04-01")).toEqual(["2027-03-01T18:00", "2027-03-08T20:00", "2027-03-22T18:00"]);
    // Renaming the series in Google doesn't bring the cancelled date back.
    google.put(G, { id: "serie", summary: "Pilates" });
    await sync();
    expect(await starts("2027-03-01", "2027-04-01")).toEqual(["2027-03-01T18:00", "2027-03-08T20:00", "2027-03-22T18:00"]);
    expect(google.writes).toEqual([]);
  });

  it("re-reads everything when the change token expires", async () => {
    google.put(G, { id: "aaaaa", summary: "Gone", start: at("2027-03-01T12:00"), end: at("2027-03-01T13:00") });
    google.put(G, { id: "bbbbb", summary: "Kept", start: at("2027-03-02T12:00"), end: at("2027-03-02T13:00") });
    await sync();
    google.cal(G).delete("aaaaa");
    google.minToken = 999;
    await sync();
    expect((await rows()).map((r) => r.title)).toEqual(["Kept"]);
  });
});

describe("imported events", () => {
  const imported = (over: object = {}) => ({ uid: "x@google.com", title: "Rent", notes: null, location: null, allDay: true, start: "2027-03-01", end: "2027-03-02", rrule: "FREQ=MONTHLY", exdates: [], recurrenceId: null, ...over });
  const rent: GoogleEvent = { id: "rent0", iCalUID: "x@google.com", summary: "Rent", start: { date: "2027-03-01" }, end: { date: "2027-03-02" }, recurrence: ["RRULE:FREQ=MONTHLY"], updated: "2026-01-01T00:00:00Z" };

  it("are linked, not copied, even from another calendar", async () => {
    const [old] = await db.insert(schema.calendars).values({ name: "Imported", color: "#000000" }).returning();
    await importRoute.POST(req("POST", { calendarId: old.id, events: [imported(), imported({ recurrenceId: "2027-04-01", title: "Rent (late)", start: "2027-04-03", end: "2027-04-04", rrule: null })] }));
    google.put(G, rent);
    google.put(G, { id: "rent0_x", recurringEventId: "rent0", iCalUID: "x@google.com", originalStartTime: { date: "2027-04-01" }, summary: "Rent (late)", start: { date: "2027-04-03" }, end: { date: "2027-04-04" } });
    await sync();
    const all = await rows();
    expect(all).toHaveLength(2);
    expect(all.every((r) => r.calendarId === calendarId && r.googleId)).toBe(true);
    expect(await starts("2027-03-01", "2027-05-02")).toEqual(["2027-03-01", "2027-04-03", "2027-05-01"]);
    expect(google.writes).toEqual([]);
  });

  it("keep edits made on the dashboard since the import", async () => {
    await importRoute.POST(req("POST", { calendarId, events: [imported()] }));
    const r = await row("Rent");
    await db.update(schema.events).set({ title: "Rent + parking", updatedAt: new Date(Date.now() + 5000), exdates: ["2027-05-01"] }).where(eq(schema.events.id, r.id));
    google.put(G, rent);
    await sync();
    expect(google.get(G, "rent0")!.summary).toBe("Rent + parking");
    expect(google.live(G)).toHaveLength(1);
    expect(google.get(G, "rent0_20270501")!.status).toBe("cancelled");
  });

  it("that Google no longer has stay here and aren't put back", async () => {
    await importRoute.POST(req("POST", { calendarId, events: [imported()] }));
    await sync();
    expect(await rows()).toHaveLength(1);
    expect(google.live(G)).toHaveLength(0);
  });

  it("don't double birthdays that came from contacts", async () => {
    await importRoute.POST(req("POST", { calendarId, events: [imported({ uid: "bday-Sam Lee-0512", title: "🎂 Sam Lee", start: "1990-05-12", end: "1990-05-13", rrule: "FREQ=YEARLY" })] }));
    google.put(G, { id: "bday1", eventType: "birthday", summary: "Sam Lee's birthday", start: { date: "2027-05-12" }, end: { date: "2027-05-13" }, recurrence: ["RRULE:FREQ=YEARLY"] });
    await sync();
    expect(await rows()).toHaveLength(1);
  });
});

describe("to Google", () => {
  it("sends events made before and after connecting, once", async () => {
    await db.insert(schema.events).values({ calendarId, title: "Older", start: "2027-02-01T09:00", end: "2027-02-01T10:00" });
    await create({ rrule: "FREQ=WEEKLY;UNTIL=20270320T235900Z" });
    await sync();
    await sync();
    expect(google.live(G).map((e) => e.summary).sort()).toEqual(["Dentist", "Older"]);
    const sent = google.live(G).find((e) => e.summary === "Dentist")!;
    expect(sent.recurrence).toEqual(["RRULE:FREQ=WEEKLY;UNTIL=20270321T065900Z"]);
    expect(sent.start).toEqual({ dateTime: "2027-03-01T16:00:00.000Z", timeZone: "America/Vancouver" });
    expect(await rows()).toHaveLength(2);
  });

  it("only sends what changed", async () => {
    google.put(G, { id: "aaaaa", summary: "Call", description: "<b>x</b>", start: at("2027-03-01T12:00"), end: at("2027-03-01T13:00") });
    await sync();
    const r = await row("Call");
    await edit(r.id, { changes: input({ title: "Call Sam", notes: r.notes, start: r.start, end: r.end }) });
    await sync();
    expect(google.get(G, "aaaaa")).toMatchObject({ summary: "Call Sam", description: "<b>x</b>" });
  });

  it("merges edits made on both sides", async () => {
    google.put(G, { id: "aaaaa", summary: "Call", start: at("2027-03-01T12:00"), end: at("2027-03-01T13:00") });
    await sync();
    const r = await row("Call");
    await edit(r.id, { changes: input({ title: "Call Sam", start: r.start, end: r.end }) });
    google.put(G, { id: "aaaaa", start: at("2027-03-01T14:00"), end: at("2027-03-01T15:00") });
    await sync();
    expect(await row("Call Sam")).toMatchObject({ start: "2027-03-01T14:00", googleDirty: 0 });
    expect(google.get(G, "aaaaa")!.summary).toBe("Call Sam");
  });

  it("switches between timed and all-day", async () => {
    const e = await create();
    await sync();
    await edit(e.id, { changes: input({ allDay: true, start: "2027-03-01", end: "2027-03-02" }) });
    await sync();
    expect(google.live(G)[0].start).toEqual({ date: "2027-03-01" });
  });

  it("edits and deletes single occurrences", async () => {
    const e = await create({ rrule: "FREQ=WEEKLY;COUNT=4" });
    await sync();
    await edit(e.id, { scope: "this", originalStart: "2027-03-08T09:00", changes: input({ title: "Moved", start: "2027-03-09T09:00", end: "2027-03-09T10:00" }) });
    await del(e.id, "?scope=this&originalStart=2027-03-15T09:00");
    await sync();
    const id = e.id.replaceAll("-", "");
    expect(google.get(G, `${id}_20270308T0900`)).toMatchObject({ summary: "Moved", status: "confirmed" });
    expect(google.get(G, `${id}_20270315T0900`)!.status).toBe("cancelled");
    await sync();
    const expected = ["2027-03-01T09:00", "2027-03-09T09:00", "2027-03-22T09:00"];
    expect(await starts("2027-03-01", "2027-04-01")).toEqual(expected);
    // Deleting the edited occurrence removes it in Google too.
    await del((await row("Moved")).id, "?scope=this");
    await sync();
    expect(google.get(G, `${id}_20270308T0900`)!.status).toBe("cancelled");
    expect(await starts("2027-03-01", "2027-04-01")).toEqual(["2027-03-01T09:00", "2027-03-22T09:00"]);
  });

  it("splits a series for this and following", async () => {
    const e = await create({ rrule: "FREQ=WEEKLY" });
    await sync();
    await edit(e.id, { scope: "following", originalStart: "2027-03-15T09:00", changes: input({ title: "New time", rrule: "FREQ=WEEKLY", start: "2027-03-15T11:00", end: "2027-03-15T12:00" }) });
    await sync();
    await sync();
    expect(google.live(G)).toHaveLength(2);
    expect(await starts("2027-03-01", "2027-03-29")).toEqual(["2027-03-01T09:00", "2027-03-08T09:00", "2027-03-15T11:00", "2027-03-22T11:00"]);
  });

  it("deletes, and doesn't bring the event back", async () => {
    const e = await create();
    await sync();
    await del(e.id);
    await sync();
    await sync();
    expect(google.live(G)).toHaveLength(0);
    expect(await rows()).toHaveLength(0);
  });

  it("moves events between calendars", async () => {
    const [work] = await db.insert(schema.calendars).values({ name: "Work", color: "#112233", googleId: "work" }).returning();
    const [local] = await db.insert(schema.calendars).values({ name: "Local", color: "#112233" }).returning();
    const e = await create();
    await sync();
    await edit(e.id, { changes: input({ calendarId: work.id }) });
    await sync();
    await sync();
    expect([google.live(G).length, google.live("work").length, (await rows()).length]).toEqual([0, 1, 1]);
    await edit(e.id, { changes: input({ calendarId: local.id }) });
    await sync();
    await sync();
    expect([google.live("work").length, (await rows()).length]).toEqual([0, 1]);
  });

  it("retries after an outage and notes a refusal", async () => {
    await create();
    google.intercept = (m) => (m === "POST" ? { status: 503 } : undefined);
    await syncNow();
    expect((await syncStatus()).error).toContain("503");
    google.intercept = (m) => (m === "POST" ? { status: 403, reason: "forbiddenForNonOrganizer" } : undefined);
    await sync();
    expect((await syncStatus()).problems[0]).toContain("Dentist");
    expect(await rows()).toHaveLength(1);
  });

  it("keeps events on both sides when a calendar stops syncing, and links them again later", async () => {
    await create();
    await sync();
    const [cal] = await db.select().from(schema.calendars).where(eq(schema.calendars.id, calendarId));
    await unlinkCalendar(cal);
    expect([google.live(G).length, (await rows()).length]).toEqual([1, 1]);
    await db.update(schema.calendars).set({ googleId: G }).where(eq(schema.calendars.id, calendarId));
    await sync();
    expect([google.live(G).length, (await rows()).length]).toEqual([1, 1]);
  });

  it("refuses edits to view-only calendars", async () => {
    await db.update(schema.calendars).set({ googleReadOnly: true }).where(eq(schema.calendars.id, calendarId));
    expect((await eventsRoute.POST(req("POST", input()))).status).toBe(400);
  });
});

describe("auto-decline", () => {
  const invite = (over: Partial<GoogleEvent> = {}): GoogleEvent => ({
    id: "invit", summary: "Sync-up", start: at("2027-03-01T09:30"), end: at("2027-03-01T10:30"), organizer: {},
    attendees: [{ email: "boss@x.com", responseStatus: "accepted" }, { email: G, self: true, responseStatus: "needsAction" }], ...over,
  });

  beforeEach(() => vi.useFakeTimers({ now: new Date("2027-02-20T12:00:00Z"), toFake: ["Date"] }));
  beforeEach(() => kvSet("google:tokens", { accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 3600_000 }));
  afterEach(() => vi.useRealTimers());

  it("declines unanswered invitations that overlap, keeping other guests", async () => {
    await create({ type: "ooo", title: "Away", autoDecline: true });
    google.put(G, invite());
    google.put(G, invite({ id: "later", start: at("2027-03-01T10:00"), end: at("2027-03-01T11:00") }));
    google.put(G, invite({ id: "yessa", attendees: [{ email: G, self: true, responseStatus: "accepted" }] }));
    google.put(G, invite({ id: "owned", organizer: { self: true } }));
    await sync();
    const answers = (id: string) => google.get(G, id)!.attendees!.map((a) => a.responseStatus);
    expect(answers("invit")).toEqual(["accepted", "declined"]);
    expect(answers("later")).toEqual(["accepted", "needsAction"]);
    expect(answers("yessa")).toEqual(["accepted"]);
    expect(answers("owned")).toEqual(["accepted", "needsAction"]);
  });

  it("declines only the overlapping occurrence of a series", async () => {
    await create({ type: "focus", title: "Focus", autoDecline: true, start: "2027-03-08T09:00", end: "2027-03-08T11:00" });
    google.put(G, invite({ recurrence: ["RRULE:FREQ=WEEKLY;COUNT=4"] }));
    await sync();
    await sync();
    expect(google.get(G, "invit")!.attendees![1].responseStatus).toBe("needsAction");
    expect(google.get(G, "invit_20270308T0930")!.attendees![1].responseStatus).toBe("declined");
    expect(google.writes.filter((w) => w.startsWith("PATCH"))).toHaveLength(1);
  });

  it("does nothing unless the block asks for it", async () => {
    await create({ type: "focus", title: "Focus" });
    google.put(G, invite());
    await sync();
    expect(google.get(G, "invit")!.attendees![1].responseStatus).toBe("needsAction");
  });

  it("lets all-day invitations through focus time but not out-of-office", () => {
    const base = { rrule: null, exdates: [], allDay: false };
    const day = { ...base, id: "i", allDay: true, start: "2027-03-01", end: "2027-03-02" } as unknown as EventRow;
    const block = (type: string) => ({ ...base, id: "b", type, start: "2027-03-01T09:00", end: "2027-03-01T11:00" }) as unknown as EventRow;
    expect(overlappingInvites([block("focus")], [day], "2027-02-20T12:00")).toHaveLength(0);
    expect(overlappingInvites([block("ooo")], [day], "2027-02-20T12:00")).toHaveLength(1);
  });
});
