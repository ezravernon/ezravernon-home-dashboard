/**
 * Turns Google Calendar .ics exports (and contact .vcf files, for birthdays)
 * into plain events in Victoria wall-clock time. Runs in the browser, so big
 * exports never hit the server's upload limit.
 */
import ICAL from "ical.js";
import { addDays, toWall } from "./time";
import { setRulePart, untilValue } from "./recurrence";

export type ImportedEvent = {
  uid: string;
  title: string;
  notes: string | null;
  location: string | null;
  allDay: boolean;
  start: string;
  end: string;
  rrule: string | null;
  exdates: string[];
  /** Set on an edited occurrence of a recurring event. */
  recurrenceId: string | null;
};

export type ParsedCalendar = { name: string; events: ImportedEvent[]; skipped: number };

const pad = (n: number) => String(n).padStart(2, "0");

type ICALTime = InstanceType<typeof ICAL.Time>;

function timeToWall(t: ICALTime): string {
  if (t.isDate) return `${t.year}-${pad(t.month)}-${pad(t.day)}`;
  return toWall(t.toJSDate());
}

export function parseIcs(text: string, fallbackName = "Imported"): ParsedCalendar {
  const root = new ICAL.Component(ICAL.parse(text));
  for (const tz of root.getAllSubcomponents("vtimezone")) {
    try {
      ICAL.TimezoneService.register(new ICAL.Timezone(tz));
    } catch {
      /* ignore broken zone definitions */
    }
  }
  const name = String(root.getFirstPropertyValue("x-wr-calname") ?? fallbackName);
  const events: ImportedEvent[] = [];
  let skipped = 0;

  for (const vevent of root.getAllSubcomponents("vevent")) {
    try {
      const ev = new ICAL.Event(vevent);
      if (String(vevent.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED" && !ev.isRecurrenceException()) {
        skipped++;
        continue;
      }
      const startT = ev.startDate;
      if (!startT) {
        skipped++;
        continue;
      }
      const allDay = startT.isDate;
      const start = timeToWall(startT);
      let end = ev.endDate ? timeToWall(ev.endDate) : allDay ? addDays(start, 1) : start;
      if (allDay && end <= start) end = addDays(start, 1);
      if (!allDay && end < start) end = start;

      let rrule: string | null = null;
      const recur = vevent.getFirstPropertyValue("rrule") as InstanceType<typeof ICAL.Recur> | null;
      if (recur) {
        rrule = recur.toString();
        if (recur.until) rrule = setRulePart(rrule, "UNTIL", untilValue(timeToWall(recur.until)));
      }
      const exdates: string[] = [];
      for (const prop of vevent.getAllProperties("exdate")) {
        for (const v of prop.getValues() as ICALTime[]) exdates.push(allDay ? timeToWall(v).slice(0, 10) : timeToWall(v));
      }
      const rid = vevent.getFirstPropertyValue("recurrence-id") as ICALTime | null;

      events.push({
        uid: ev.uid || `${start}-${ev.summary}`,
        title: ev.summary?.trim() || "(No title)",
        notes: ev.description?.trim() || null,
        location: ev.location?.trim() || null,
        allDay,
        start,
        end,
        rrule,
        exdates,
        recurrenceId: rid ? (rid.isDate ? timeToWall(rid).slice(0, 10) : timeToWall(rid)) : null,
      });
    } catch {
      skipped++;
    }
  }
  return { name, events, skipped };
}

/** Birthdays from a contacts export (.vcf), as yearly all-day events. */
export function parseVcfBirthdays(text: string): ParsedCalendar {
  const events: ImportedEvent[] = [];
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  for (const card of unfolded.split(/BEGIN:VCARD/i).slice(1)) {
    const fn = /^FN[^:]*:(.*)$/im.exec(card)?.[1]?.trim();
    const bday = /^BDAY[^:]*:(.*)$/im.exec(card)?.[1]?.trim();
    if (!fn || !bday) continue;
    // 1990-05-12, 19900512, --05-12, --0512
    const m = /^(\d{4}|--)-?(\d{2})-?(\d{2})/.exec(bday);
    if (!m) continue;
    const year = m[1] === "--" ? "2000" : m[1];
    const start = `${year}-${m[2]}-${m[3]}`;
    events.push({
      uid: `bday-${fn}-${m[2]}${m[3]}`,
      title: `🎂 ${fn}`,
      notes: m[1] !== "--" ? `Born ${m[1]}` : null,
      location: null,
      allDay: true,
      start,
      end: addDays(start, 1),
      rrule: "FREQ=YEARLY",
      exdates: [],
      recurrenceId: null,
    });
  }
  return { name: "Birthdays", events, skipped: 0 };
}
