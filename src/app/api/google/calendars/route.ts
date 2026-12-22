import { eq, isNotNull } from "drizzle-orm";
import { bad, body, json } from "@/lib/api";
import { normalizeHex } from "@/lib/color";
import { getDb, schema } from "@/lib/db";
import { GoogleError, SignInExpired, google } from "@/lib/google/client";
import { unlinkCalendar } from "@/lib/google/sync";
import type { GoogleCalendarInfo, GoogleLink } from "@/lib/google/types";

type Entry = { id: string; summary: string; summaryOverride?: string; backgroundColor?: string; primary?: boolean; accessRole: string };

async function googleCalendars(): Promise<GoogleCalendarInfo[]> {
  const db = await getDb();
  const linked = await db.select().from(schema.calendars).where(isNotNull(schema.calendars.googleId));
  const { items = [] } = await google<{ items?: Entry[] }>("/users/me/calendarList", { query: { maxResults: "250", minAccessRole: "reader" } });
  return items.map((c) => ({
    id: c.id,
    name: c.summaryOverride ?? c.summary,
    color: normalizeHex(c.backgroundColor ?? "") ?? "#5b8cff",
    primary: !!c.primary,
    readOnly: c.accessRole === "reader",
    linkedTo: linked.find((l) => l.googleId === c.id)?.id ?? null,
  }));
}

const problem = (e: unknown) => {
  if (e instanceof SignInExpired || e instanceof GoogleError) return bad(e.message, 502);
  throw e;
};

/** The account's Google calendars, and which dashboard calendar each one syncs with. */
export async function GET() {
  try {
    return json(await googleCalendars());
  } catch (e) {
    return problem(e);
  }
}

/** PUT { links: [{ googleId, target }], profileId } – target is a dashboard calendar id, "new" or "skip". */
export async function PUT(request: Request) {
  const { links, profileId } = await body<{ links?: GoogleLink[]; profileId?: string | null }>(request);
  if (!Array.isArray(links)) return bad("links are required");
  const chosen = links.map((l) => l.target).filter((t) => t !== "new" && t !== "skip");
  if (new Set(chosen).size !== chosen.length) return bad("Two Google calendars can't sync with the same dashboard calendar");

  let available: GoogleCalendarInfo[];
  try {
    available = await googleCalendars();
  } catch (e) {
    return problem(e);
  }
  const wanted = links.flatMap((l) => {
    const info = available.find((c) => c.id === l.googleId);
    // "new" for a calendar that already has one means keep it.
    return info ? [{ info, target: l.target === "new" && info.linkedTo ? info.linkedTo : l.target }] : [];
  });
  const db = await getDb();
  // Undo old links first, so calendars can swap partners.
  for (const { info, target } of wanted) {
    if (!info.linkedTo || info.linkedTo === target) continue;
    const [old] = await db.select().from(schema.calendars).where(eq(schema.calendars.id, info.linkedTo));
    if (old) await unlinkCalendar(old);
  }
  for (const { info, target } of wanted) {
    if (target === "skip" || target === info.linkedTo) continue;
    const link = { googleId: info.id, googlePrimary: info.primary, googleReadOnly: info.readOnly, googleSyncToken: null };
    if (target === "new") await db.insert(schema.calendars).values({ name: info.name, color: info.color, profileId: profileId || null, kind: "other", ...link });
    else await db.update(schema.calendars).set(link).where(eq(schema.calendars.id, target));
  }
  return json({ ok: true });
}
