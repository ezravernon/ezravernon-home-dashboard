"use client";

import { useState } from "react";
import { Modal } from "../Modal";
import { AutoTextarea } from "../AutoTextarea";
import { useInstances } from "./useCalendar";
import { workingMinutes } from "@/lib/working-hours";
import type { EventType, InviteResponse, Profile } from "@/lib/db/schema";
import { api } from "@/lib/client";
import { HOLIDAYS_CALENDAR, type CalendarInfo, type EditScope, type EventInput, type Instance } from "@/lib/calendar-types";
import { WEEKDAYS, buildRRule, describeRule, parseRRule, type RepeatModel } from "@/lib/recurrence";
import { addDays, addMinutes, dayOfWeek, minutesBetween, formatTime, longDate, todayWall } from "@/lib/time";

type Props = {
  instance?: Instance;
  /** For a new event: where it starts. */
  start?: string;
  allDay?: boolean;
  calendars: CalendarInfo[];
  defaultCalendarId?: string;
  profile: Profile;
  use24h: boolean;
  onClose: () => void;
  onSaved: (calendarId: string) => void;
};

const TYPES: Array<{ id: EventType; label: string }> = [
  { id: "event", label: "Event" },
  { id: "focus", label: "Focus time" },
  { id: "ooo", label: "Out of office" },
];
const RESPONSE_LABEL: Record<InviteResponse, string> = {
  needsAction: "not answered yet",
  accepted: "you accepted",
  declined: "you declined",
  tentative: "you answered maybe",
};
const DEFAULT_TITLE: Record<EventType, string> = { event: "", focus: "Focus time", ooo: "Out of office" };

const DAY_LABELS: Record<string, string> = { MO: "M", TU: "T", WE: "W", TH: "T", FR: "F", SA: "S", SU: "S" };

export function EventEditor(props: Props) {
  const { instance, calendars, onClose, onSaved, use24h } = props;
  const writable = calendars.filter((c) => !c.readOnly);
  const initStart = instance?.start ?? props.start ?? "";
  const initAllDay = instance?.allDay ?? props.allDay ?? false;
  const initEnd = instance?.end ?? (initAllDay ? addDays(initStart.slice(0, 10), 1) : addMinutes(initStart, 60));

  const [title, setTitle] = useState(instance?.title ?? "");
  const [calendarId, setCalendarId] = useState(instance?.calendarId ?? props.defaultCalendarId ?? writable[0]?.id ?? "");
  const [type, setType] = useState<EventType>(instance?.type ?? "event");
  const [autoDecline, setAutoDecline] = useState(instance?.autoDecline ?? false);
  const [allDay, setAllDay] = useState(initAllDay);
  const [startDate, setStartDate] = useState(initStart.slice(0, 10));
  const [startTime, setStartTime] = useState(initAllDay ? "09:00" : initStart.slice(11, 16));
  // All-day end dates are exclusive in storage; show the inclusive last day.
  const [endDate, setEndDate] = useState(initAllDay ? addDays(initEnd, -1) : initEnd.slice(0, 10));
  const [endTime, setEndTime] = useState(initAllDay ? "10:00" : initEnd.slice(11, 16));
  const [location, setLocation] = useState(instance?.location ?? "");
  const [notes, setNotes] = useState(instance?.notes ?? "");
  const originalRule = instance?.rrule ?? null;
  const parsed = parseRRule(originalRule, initStart);
  const [repeat, setRepeat] = useState<RepeatModel | null>(parsed);
  const [ruleTouched, setRuleTouched] = useState(false);
  const [askScope, setAskScope] = useState<null | "save" | "delete">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const readOnly = instance?.readOnly;
  const start = allDay ? startDate : `${startDate}T${startTime}`;
  const end = allDay ? addDays(endDate, 1) : `${endDate}T${endTime}`;
  const rrule = ruleTouched ? (repeat ? buildRRule(repeat, start) : null) : originalRule;

  function updateRepeat(changes: Partial<RepeatModel>) {
    setRuleTouched(true);
    setRepeat((r) => ({ ...(r ?? parseRRule(null, start)!), ...changes }));
  }

  function changeStartDate(v: string) {
    // Keep the length of the event when moving its start.
    const len = minutesBetween(startDate, endDate);
    setStartDate(v);
    if (v) setEndDate(addDays(v, Math.max(0, Math.round(len / 1440))));
  }
  function changeStartTime(v: string) {
    if (!allDay && v) {
      const len = minutesBetween(`${startDate}T${startTime}`, `${endDate}T${endTime}`);
      const newEnd = addMinutes(`${startDate}T${v}`, Math.max(0, len));
      setEndDate(newEnd.slice(0, 10));
      setEndTime(newEnd.slice(11, 16));
    }
    setStartTime(v);
  }

  const input = (): EventInput => ({ calendarId, type, autoDecline, title: title.trim() || DEFAULT_TITLE[type], notes, location, allDay, start, end, rrule });

  async function run(action: "save" | "delete", scope: EditScope) {
    setBusy(true);
    setError("");
    try {
      if (action === "save") {
        if (!instance) await api("/api/events", { body: input() });
        else {
          // An edited occurrence edits itself for "this", its series otherwise.
          const target = scope === "this" ? instance.eventId : instance.seriesId;
          await api(`/api/events/${target}`, {
            method: "PATCH",
            body: { scope, originalStart: instance.originalStart ?? instance.start, changes: input() },
          });
        }
      } else if (instance) {
        const target = scope === "this" ? instance.eventId : instance.seriesId;
        const q = new URLSearchParams({ scope, originalStart: instance.originalStart ?? instance.start });
        await api(`/api/events/${target}?${q}`, { method: "DELETE" });
      }
      onSaved(calendarId);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      setAskScope(null);
    }
  }

  function submit(action: "save" | "delete") {
    if (instance?.recurring) setAskScope(action);
    else run(action, "all");
  }

  if (readOnly && instance) {
    return (
      <Modal title={instance.title} onClose={onClose}>
        <p>
          {longDate(instance.start.slice(0, 10))}
          {!instance.allDay && `, ${formatTime(instance.start, use24h)} – ${formatTime(instance.end, use24h)}`}
        </p>
        {instance.notes && <p className="muted notes-text">{instance.notes}</p>}
        {instance.location && <p>{instance.location}</p>}
        <p className="small muted">
          {instance.calendarId === HOLIDAYS_CALENDAR.id ? "From the built-in BC holidays calendar." : "From a Google calendar that can only be viewed here."}
        </p>
      </Modal>
    );
  }

  if (askScope) {
    const verb = askScope === "save" ? "Change" : "Delete";
    return (
      <Modal title={`${verb} a repeating event`} onClose={() => setAskScope(null)}>
        <p className="muted">“{title || instance?.title}” repeats. What should this apply to?</p>
        <div className="stack">
          {!(askScope === "save" && ruleTouched) && (
            <button className="btn" disabled={busy} onClick={() => run(askScope, "this")}>
              Only this event
            </button>
          )}
          <button className="btn" disabled={busy} onClick={() => run(askScope, "following")}>
            This and following events
          </button>
          <button className={`btn ${askScope === "delete" ? "danger" : "primary"}`} disabled={busy} onClick={() => run(askScope, "all")}>
            All events in the series
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </Modal>
    );
  }

  return (
    <Modal title={instance ? "Edit event" : "New event"} onClose={onClose}>
      <div className="segmented" style={{ alignSelf: "flex-start" }}>
        {TYPES.map((t) => (
          <button
            key={t.id}
            className={type === t.id ? "on" : ""}
            onClick={() => {
              setType(t.id);
              if (t.id === "focus") setAllDay(false);
              // Declining is the point of out-of-office, and optional for focus time.
              setAutoDecline(t.id === "ooo");
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={DEFAULT_TITLE[type] || "Title"} autoFocus={!instance} />
      <div className="form-grid two">
        <label>
          Calendar
          <select value={calendarId} onChange={(e) => setCalendarId(e.target.value)}>
            {writable.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        {type === "focus" ? (
          <span className="small muted" style={{ alignSelf: "center" }}>Blocks this time for uninterrupted work.</span>
        ) : (
          <label className="check" style={{ alignSelf: "end", height: 44 }}>
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
          </label>
        )}
        <label>
          Starts
          <div className="row">
            <input type="date" value={startDate} onChange={(e) => changeStartDate(e.target.value)} />
            {!allDay && <input type="time" value={startTime} onChange={(e) => changeStartTime(e.target.value)} />}
          </div>
        </label>
        <label>
          Ends
          <div className="row">
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            {!allDay && <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />}
          </div>
        </label>
      </div>

      {type !== "event" &&
        (calendars.find((c) => c.id === calendarId)?.google ? (
          <label className="check">
            <input type="checkbox" checked={autoDecline} onChange={(e) => setAutoDecline(e.target.checked)} />
            Automatically decline Google invitations that overlap
          </label>
        ) : (
          <p className="small muted">To decline invitations automatically, choose a calendar that syncs with Google.</p>
        ))}
      {instance?.response && <p className="small muted">Invitation: {RESPONSE_LABEL[instance.response]}</p>}

      <RepeatEditor
        repeat={repeat}
        ruleText={!repeat && originalRule && !ruleTouched ? describeRule({ start: initStart, rrule: originalRule }) : null}
        onChange={updateRepeat}
        onCustomReset={() => {
          setRuleTouched(true);
          setRepeat(parseRRule(null, start));
        }}
      />

      <label>
        Location
        <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Optional" />
      </label>
      <label>
        Notes
        <AutoTextarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
      </label>

      {!allDay && <TimeNotices type={type} start={start} end={end} seriesId={instance?.seriesId} calendars={calendars} profile={props.profile} use24h={use24h} />}

      {error && <p className="error">{error}</p>}
      <div className="row">
        {instance && (
          <button className="btn danger" disabled={busy} onClick={() => submit("delete")}>
            Delete
          </button>
        )}
        <span className="spacer" />
        {instance && !instance.allDay && (
          <span className="small muted">
            {formatTime(instance.start, use24h)} – {formatTime(instance.end, use24h)}
          </span>
        )}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={busy || (type === "event" && !title.trim()) || !calendarId} onClick={() => submit("save")}>
          Save
        </button>
      </div>
    </Modal>
  );
}

/** Points out clashes with focus time, and focus time that clashes or falls outside working hours. */
function TimeNotices({
  type,
  start,
  end,
  seriesId,
  calendars,
  profile,
  use24h,
}: {
  type: EventType;
  start: string;
  end: string;
  seriesId?: string;
  calendars: CalendarInfo[];
  profile: Profile;
  use24h: boolean;
}) {
  // Date and time boxes are briefly empty while being edited.
  const valid = start.length === 16 && end.length === 16 && end > start;
  const from = valid ? start.slice(0, 10) : todayWall();
  const mine = calendars.filter((c) => !c.readOnly && (c.profileId === null || c.profileId === profile.id));
  const { instances } = useInstances(from, addDays(valid ? end.slice(0, 10) : from, 1), mine.map((c) => c.id));
  if (!valid) return null;

  const clashes = instances.filter((i) => !i.allDay && i.seriesId !== seriesId && i.start < end && i.end > start && i.response !== "declined" && (type === "focus" || i.type !== "event"));
  const day = start.slice(0, 10);
  const hours = profile.settings.workingHours;
  const outside =
    type === "focus" &&
    !!hours?.enabled &&
    !workingMinutes(hours, dayOfWeek(day)).some(([a, b]) => minutesBetween(`${day}T00:00`, start) >= a && minutesBetween(`${day}T00:00`, end) <= b);

  return (
    <>
      {clashes.length > 0 && (
        <p className="notice">
          Overlaps {clashes.map((i) => `${i.title} (${formatTime(i.start, use24h)} – ${formatTime(i.end, use24h)})`).join(", ")}
        </p>
      )}
      {outside && <p className="notice">Outside your working hours</p>}
    </>
  );
}

function RepeatEditor({
  repeat,
  ruleText,
  onChange,
  onCustomReset,
}: {
  repeat: RepeatModel | null;
  ruleText: string | null;
  onChange: (c: Partial<RepeatModel>) => void;
  onCustomReset: () => void;
}) {
  if (!repeat) {
    // An imported rule the simple editor can't represent: keep it unless replaced.
    return (
      <div className="repeat-box">
        <span className="small muted">Repeats {ruleText}</span>
        <button className="chip" onClick={onCustomReset}>Change repeat</button>
      </div>
    );
  }
  const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year", none: "" }[repeat.freq];
  return (
    <div className="repeat-box">
      <div className="row wrap">
        <span className="small muted">Repeat</span>
        <div className="segmented">
          {(["none", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const).map((f) => (
            <button key={f} className={repeat.freq === f ? "on" : ""} onClick={() => onChange({ freq: f })}>
              {{ none: "Never", DAILY: "Daily", WEEKLY: "Weekly", MONTHLY: "Monthly", YEARLY: "Yearly" }[f]}
            </button>
          ))}
        </div>
      </div>
      {repeat.freq !== "none" && (
        <>
          <div className="row wrap">
            <span className="small muted">Every</span>
            <input
              type="number"
              min={1}
              max={99}
              value={repeat.interval}
              onChange={(e) => onChange({ interval: Math.max(1, Number(e.target.value) || 1) })}
              style={{ width: 70 }}
            />
            <span className="small muted">{unit}{repeat.interval > 1 ? "s" : ""}</span>
            {repeat.freq === "WEEKLY" &&
              WEEKDAYS.map((d) => (
                <button
                  key={d}
                  className={`day-toggle ${repeat.byDay.includes(d) ? "on" : ""}`}
                  onClick={() =>
                    onChange({
                      byDay: repeat.byDay.includes(d) ? repeat.byDay.filter((x) => x !== d) : [...repeat.byDay, d],
                    })
                  }
                >
                  {DAY_LABELS[d]}
                </button>
              ))}
            {repeat.freq === "MONTHLY" && (
              <div className="segmented">
                <button className={repeat.monthlyMode === "date" ? "on" : ""} onClick={() => onChange({ monthlyMode: "date" })}>
                  Same date
                </button>
                <button className={repeat.monthlyMode === "weekday" ? "on" : ""} onClick={() => onChange({ monthlyMode: "weekday" })}>
                  Same weekday
                </button>
              </div>
            )}
          </div>
          <div className="row wrap">
            <span className="small muted">Ends</span>
            <div className="segmented">
              {(["never", "on", "after"] as const).map((e) => (
                <button key={e} className={repeat.ends === e ? "on" : ""} onClick={() => onChange({ ends: e })}>
                  {{ never: "Never", on: "On date", after: "After" }[e]}
                </button>
              ))}
            </div>
            {repeat.ends === "on" && <input type="date" value={repeat.until} onChange={(e) => onChange({ until: e.target.value })} style={{ width: 170 }} />}
            {repeat.ends === "after" && (
              <>
                <input type="number" min={1} value={repeat.count} onChange={(e) => onChange({ count: Math.max(1, Number(e.target.value) || 1) })} style={{ width: 80 }} />
                <span className="small muted">times</span>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
