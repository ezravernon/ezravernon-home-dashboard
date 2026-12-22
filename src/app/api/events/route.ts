import { bad, body, json } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { instancesBetween } from "@/lib/calendar-server";
import type { EventInput } from "@/lib/calendar-types";
import { validateEvent } from "@/lib/event-validate";

/** GET /api/events?from=YYYY-MM-DD&to=YYYY-MM-DD[&calendars=id,id] (to is exclusive) */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!from || !to || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return bad("from and to are required");
  const calendars = url.searchParams.get("calendars");
  return json(await instancesBetween(from, to, calendars ? calendars.split(",").filter(Boolean) : undefined));
}

export async function POST(request: Request) {
  const input = await body<EventInput>(request);
  const error = validateEvent(input);
  if (error) return bad(error);
  const db = await getDb();
  const [row] = await db
    .insert(schema.events)
    .values({
      calendarId: input.calendarId,
      type: input.type ?? "event",
      title: input.title.trim(),
      notes: input.notes || null,
      location: input.location || null,
      allDay: input.allDay,
      start: input.start,
      end: input.end,
      rrule: input.rrule || null,
    })
    .returning();
  return json(row, 201);
}
