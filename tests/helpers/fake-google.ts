import type { GoogleEvent } from "@/lib/google/convert";
import { occurrences } from "@/lib/recurrence";
import { fromGoogle, googleTimeToWall } from "@/lib/google/convert";
import { isAllDayString, wallToInstant } from "@/lib/time";

type Stored = GoogleEvent & { seq: number };

/** Enough of the Calendar API to sync against: change tokens, patches, moves and occurrences. */
export class FakeGoogle {
  seq = 1;
  calendars = new Map<string, Map<string, Stored>>();
  writes: string[] = [];
  /** Return a response to fail the next matching request. */
  intercept: ((method: string, path: string) => { status: number; reason?: string } | undefined) | null = null;
  minToken = 0;

  cal(id: string) {
    if (!this.calendars.has(id)) this.calendars.set(id, new Map());
    return this.calendars.get(id)!;
  }
  /** Someone edits in Google itself. */
  put(cal: string, e: GoogleEvent) {
    const old = this.cal(cal).get(e.id);
    const next = { status: "confirmed" as const, iCalUID: `${e.id}@google.com`, organizer: { self: true }, ...old, ...e, updated: e.updated ?? new Date().toISOString(), seq: ++this.seq };
    this.cal(cal).set(e.id, next);
    return next;
  }
  get(cal: string, id: string) {
    return this.cal(cal).get(id);
  }
  live(cal: string) {
    return [...this.cal(cal).values()].filter((e) => e.status !== "cancelled");
  }

  private instances(cal: string, seriesId: string): GoogleEvent[] {
    const s = this.get(cal, seriesId)!;
    const f = fromGoogle(s);
    const list = occurrences({ id: s.id, ...f }, "2026-01-01", "2028-01-01").map((o) => {
      const time = (w: string) => (isAllDayString(w) ? { date: w } : { dateTime: wallToInstant(w).toISOString() });
      const id = `${seriesId}_${o.start.replace(/[-:]/g, "")}`;
      return this.get(cal, id) ?? { ...s, recurrence: undefined, id, recurringEventId: seriesId, originalStartTime: time(o.start), start: time(o.start), end: time(o.end) };
    });
    return list;
  }

  fetch = async (input: URL | string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const reply = (status: number, data?: unknown) => new Response(status === 204 ? null : JSON.stringify(data ?? {}), { status });
    const fail = (status: number, reason = "") => reply(status, { error: { message: `fake ${status}`, errors: [{ reason }] } });
    const hit = this.intercept?.(method, url.pathname);
    if (hit) return fail(hit.status, hit.reason);
    if (method !== "GET") this.writes.push(`${method} ${decodeURIComponent(url.pathname.split("/calendars/")[1])}`);
    const [cal, , id, action] = url.pathname.split("/calendars/")[1].split("/").map(decodeURIComponent);
    const events = this.cal(cal);
    const body = init.body ? JSON.parse(String(init.body)) : {};

    if (!id && method === "GET") {
      const token = url.searchParams.get("syncToken");
      if (token && Number(token) < this.minToken) return fail(410, "fullSyncRequired");
      const items = [...events.values()].filter((e) => (token ? e.seq > Number(token) : e.status !== "cancelled" || e.recurringEventId));
      return reply(200, {
        items: items.map((e) =>
          e.status !== "cancelled" ? e : e.recurringEventId ? { id: e.id, status: e.status, recurringEventId: e.recurringEventId, originalStartTime: e.originalStartTime } : { id: e.id, status: e.status },
        ),
        nextSyncToken: String(this.seq),
      });
    }
    if (!id) {
      if (events.has(body.id)) return fail(409, "duplicate");
      return reply(200, this.put(cal, body));
    }
    if (action === "instances") return reply(200, { items: this.instances(cal, id) });

    const current = events.get(id) ?? (id.includes("_") ? this.instances(cal, id.split("_")[0]).find((e) => e.id === id) : undefined);
    if (!current) return fail(404, "notFound");
    if (method === "GET") return reply(200, current);
    if (method === "DELETE") {
      if (current.status === "cancelled") return fail(410, "deleted");
      this.put(cal, { ...current, status: "cancelled" });
      return reply(204);
    }
    if (action === "move") {
      this.put(cal, { ...current, status: "cancelled" });
      return reply(200, this.put(url.searchParams.get("destination")!, { ...current, status: "confirmed" }));
    }
    const merge = (a: object | undefined, b: object) => Object.fromEntries(Object.entries({ ...a, ...b }).filter(([, v]) => v !== null));
    const next = { ...current, ...body };
    for (const k of ["start", "end"] as const) if (body[k]) next[k] = merge(current[k], body[k]);
    for (const k of ["start", "end"] as const) if (next[k].date && next[k].dateTime) return fail(400, "invalid");
    return reply(200, this.put(cal, next));
  };
}

export { googleTimeToWall };
