"use client";

import { useState } from "react";
import { Modal } from "../Modal";
import { api } from "@/lib/client";
import type { CalendarInfo, EditScope, EventInput, Instance } from "@/lib/calendar-types";
import { WEEKDAYS, buildRRule, describeRule, parseRRule, type RepeatModel } from "@/lib/recurrence";
import { addDays, addMinutes, minutesBetween, formatTime, longDate } from "@/lib/time";

type Props = {
  instance?: Instance;
  /** For a new event: where it starts. */
  start?: string;
  allDay?: boolean;
  calendars: CalendarInfo[];
  defaultCalendarId?: string;
  use24h: boolean;
  onClose: () => void;
  onSaved: () => void;
};

const DAY_LABELS: Record<string, string> = { MO: "M", TU: "T", WE: "W", TH: "T", FR: "F", SA: "S", SU: "S" };

export function EventEditor(props: Props) {
  const { instance, calendars, onClose, onSaved, use24h } = props;
  const writable = calendars.filter((c) => !c.readOnly);
  const initStart = instance?.start ?? props.start ?? "";
  const initAllDay = instance?.allDay ?? props.allDay ?? false;
  const initEnd = instance?.end ?? (initAllDay ? addDays(initStart.slice(0, 10), 1) : addMinutes(initStart, 60));

  const [title, setTitle] = useState(instance?.title ?? "");
  const [calendarId, setCalendarId] = useState(instance?.calendarId ?? props.defaultCalendarId ?? writable[0]?.id ?? "");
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

  const input = (): EventInput => ({ calendarId, title, notes, location, allDay, start, end, rrule });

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
      onSaved();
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
        <p>{longDate(instance.start.slice(0, 10))}</p>
        {instance.notes && <p className="muted">{instance.notes}</p>}
        <p className="small muted">From the built-in BC holidays calendar.</p>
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
      <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" autoFocus={!instance} />
      <div className="form-grid two">
        <label>
          Calendar
          <select value={calendarId} onChange={(e) => setCalendarId(e.target.value)}>
            {writable.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="check" style={{ alignSelf: "end", height: 44 }}>
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
        </label>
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

      <RepeatEditor
        repeat={repeat}
        ruleText={!repeat && originalRule && !ruleTouched ? describeRule({ start: initStart, rrule: originalRule }) : null}
        onChange={updateRepeat}
        onCustomReset={() => {
          setRuleTouched(true);
          setRepeat(parseRRule(null, start));
        }}
      />

      <div className="form-grid two">
        <label>
          Location
          <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Optional" />
        </label>
        <label>
          Notes
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
        </label>
      </div>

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
        <button className="btn primary" disabled={busy || !title.trim() || !calendarId} onClick={() => submit("save")}>
          Save
        </button>
      </div>
    </Modal>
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
