"use client";

import { useMemo, useState } from "react";
import { useApp } from "../AppContext";
import { Icon } from "../Icons";
import { Modal } from "../Modal";
import type { Profile } from "@/lib/db/schema";
import type { CalendarInfo, Instance } from "@/lib/calendar-types";
import { useNow } from "@/lib/client";
import { addDays, addMonths, formatTime, longDate, monthName, startOfWeek, todayWall, toWall } from "@/lib/time";
import { onCalendars, useCalendars, useInstances } from "./useCalendar";
import { TimeGrid } from "./TimeGrid";
import { MonthGrid, monthRange } from "./MonthGrid";
import { EventEditor } from "./EventEditor";

export type CalendarMode = "day" | "week" | "month";

/**
 * Day / Week / Month calendar with add, edit and delete. Used both as the
 * Home widget (compact) and as the full Calendar page.
 */
export function CalendarView({ profile, compact = false, initialMode = "day" }: { profile: Profile; compact?: boolean; initialMode?: CalendarMode }) {
  const [mode, setMode] = useState<CalendarMode>(initialMode);
  const now = useNow("minute");
  const today = todayWall(now);
  const [anchorState, setAnchor] = useState<string | null>(null);
  // Follow "today" across midnight unless the user has navigated elsewhere.
  const anchor = anchorState ?? today;
  const [editing, setEditing] = useState<null | { instance?: Instance; start?: string; allDay?: boolean }>(null);
  const [choosing, setChoosing] = useState(false);
  const { updateProfile } = useApp();
  const { calendars, available, visible, colors, everyone, setEveryone } = useCalendars(profile);
  // New events go to the main Google calendar if this profile has it, so they reach the phone too.
  const defaultCalendarId = (
    calendars.find((c) => c.googlePrimary && c.profileId === profile.id) ?? calendars.find((c) => c.kind === "personal" && c.profileId === profile.id)
  )?.id;
  const use24h = !!profile.settings?.clock24h;

  const range = useMemo(() => {
    if (mode === "day") return { from: anchor, to: addDays(anchor, 1), days: [anchor] };
    if (mode === "week") {
      const from = startOfWeek(anchor);
      return { from, to: addDays(from, 7), days: Array.from({ length: 7 }, (_, i) => addDays(from, i)) };
    }
    return { ...monthRange(anchor), days: [] as string[] };
  }, [mode, anchor]);

  const { instances: all, reload } = useInstances(range.from, range.to, available.map((c) => c.id));
  const instances = useMemo(() => onCalendars(all, visible), [all, visible]);

  const setShown = (id: string, shown: boolean) => {
    const others = (profile.settings.hiddenCalendars ?? []).filter((x) => x !== id);
    return updateProfile(profile.id, { settings: { ...profile.settings, hiddenCalendars: shown ? others : [...others, id] } });
  };
  const toggles = <CalendarToggles calendars={available} visible={visible} onChange={setShown} />;

  const nowWall = toWall(now);
  const focus = all.find((i) => i.type === "focus" && visible.some((c) => c.id === i.calendarId && !c.readOnly) && i.start <= nowWall && i.end > nowWall);

  const step = (dir: number) =>
    setAnchor(mode === "day" ? addDays(anchor, dir) : mode === "week" ? addDays(anchor, 7 * dir) : addMonths(anchor, dir));

  const title =
    mode === "day"
      ? anchor === today
        ? "Today"
        : anchor === addDays(today, 1)
          ? "Tomorrow"
          : longDate(anchor)
      : mode === "week"
        ? `${monthName(range.from, true)} ${Number(range.from.slice(8))} – ${monthName(addDays(range.to, -1), true)} ${Number(addDays(range.to, -1).slice(8))}`
        : `${monthName(anchor)} ${anchor.slice(0, 4)}`;

  const nextHour = () => {
    const base = anchor === today ? toWall(now) : `${anchor}T09:00`;
    const hour = Math.min(23, Number(base.slice(11, 13)) + (anchor === today ? 1 : 0));
    return `${anchor}T${String(hour).padStart(2, "0")}:00`;
  };

  return (
    <div className={`calendar ${compact ? "compact" : ""}`}>
      <div className="cal-toolbar">
        <div className="cal-title">
          <h2>{title}</h2>
          {mode === "day" && anchor === today && <span className="muted small">{longDate(today)}</span>}
          {focus && <span className="focus-now small">Focusing until {formatTime(focus.end, use24h)}</span>}
        </div>
        <div className="row">
          <button className="icon-btn" onClick={() => step(-1)} aria-label="Previous"><Icon name="left" /></button>
          {anchor !== today && <button className="chip" onClick={() => setAnchor(null)}>Today</button>}
          <button className="icon-btn" onClick={() => step(1)} aria-label="Next"><Icon name="right" /></button>
          <div className="segmented">
            {(["day", "week", "month"] as const).map((m) => (
              <button key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
                {m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
          {compact && (
            <button className={`icon-btn ${visible.length < available.length ? "filtered" : ""}`} onClick={() => setChoosing(true)} aria-label="Choose calendars">
              <Icon name="layers" />
            </button>
          )}
          {!compact && (
            <button className={`chip ${everyone ? "on" : ""}`} onClick={() => setEveryone(!everyone)}>
              Everyone&apos;s
            </button>
          )}
          <button className="icon-btn on" onClick={() => setEditing({ start: nextHour() })} aria-label="New event">
            <Icon name="plus" />
          </button>
        </div>
      </div>

      {mode === "month" ? (
        <MonthGrid
          anchor={anchor}
          items={instances}
          colors={colors}
          use24h={use24h}
          maxPerDay={compact ? 2 : 3}
          onPickDay={(d) => {
            setAnchor(d);
            setMode("day");
          }}
          onPick={(instance) => setEditing({ instance })}
        />
      ) : (
        <TimeGrid
          days={range.days}
          items={instances}
          colors={colors}
          use24h={use24h}
          workingHours={profile.settings.workingHours}
          hourHeight={compact ? 44 : 52}
          showHeader={mode === "week"}
          onPick={(instance) => setEditing({ instance })}
          onCreate={(start, allDay) => setEditing({ start, allDay })}
        />
      )}

      {!compact && toggles}
      {choosing && (
        <Modal title="Calendars to show" onClose={() => setChoosing(false)}>
          {toggles}
        </Modal>
      )}

      {editing && (
        <EventEditor
          instance={editing.instance}
          start={editing.start}
          allDay={editing.allDay}
          calendars={available}
          defaultCalendarId={defaultCalendarId}
          profile={profile}
          use24h={use24h}
          onClose={() => setEditing(null)}
          onSaved={(calendarId) => {
            // An event saved to a hidden calendar would seem to vanish, so show that calendar.
            if (!visible.some((c) => c.id === calendarId)) setShown(calendarId, true);
            reload();
          }}
        />
      )}
    </div>
  );
}

/** One tap shows or hides a calendar for this profile. */
function CalendarToggles({ calendars, visible, onChange }: { calendars: CalendarInfo[]; visible: CalendarInfo[]; onChange: (id: string, shown: boolean) => void }) {
  return (
    <div className="cal-toggles">
      {calendars.map((c) => {
        const on = visible.includes(c);
        return (
          <button key={c.id} className={`chip cal-toggle ${on ? "" : "off"}`} style={{ "--ev": c.color } as React.CSSProperties} aria-pressed={on} onClick={() => onChange(c.id, !on)}>
            <i /> {c.name}
          </button>
        );
      })}
    </div>
  );
}
