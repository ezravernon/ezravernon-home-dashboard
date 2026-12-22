"use client";

import { useApp } from "../AppContext";
import { Icon } from "../Icons";
import { DEFAULT_WORKING_HOURS, validRange, type HoursRange, type WorkingHours } from "@/lib/working-hours";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

/** The current profile's working hours. Days can be split into several stretches. */
export function WorkingHoursSection() {
  const { profile, updateProfile } = useApp();
  if (!profile) return null;
  const hours = profile.settings.workingHours ?? DEFAULT_WORKING_HOURS;
  const save = (changes: Partial<WorkingHours>) =>
    updateProfile(profile.id, { settings: { ...profile.settings, workingHours: { ...hours, ...changes } } });
  const setDay = (dow: number, ranges: HoursRange[]) => save({ days: hours.days.map((d, i) => (i === dow ? ranges : d)) });
  const setRange = (dow: number, index: number, changes: Partial<HoursRange>) =>
    setDay(dow, hours.days[dow].map((r, i) => (i === index ? { ...r, ...changes } : r)));

  /** A split picks up an hour after the last stretch ends. */
  const addRange = (dow: number) => {
    const last = hours.days[dow].at(-1);
    if (!last) return setDay(dow, [{ start: "09:00", end: "17:00" }]);
    const from = Math.min(22, Number(last.end.slice(0, 2)) + 1);
    const at = (h: number) => `${String(h).padStart(2, "0")}:00`;
    setDay(dow, [...hours.days[dow], { start: at(from), end: at(Math.min(23, from + 2)) }]);
  };

  return (
    <div className="stack">
      <label className="check">
        <input type="checkbox" checked={hours.enabled} onChange={(e) => save({ enabled: e.target.checked })} />
        Show {profile.name}&apos;s working hours on the calendar
      </label>
      {hours.enabled && (
        <>
          {MONDAY_FIRST.map((dow) => (
            <div key={dow} className="hours-day">
              <strong>{DAYS[dow]}</strong>
              <div className="hours-ranges">
                {hours.days[dow].length === 0 && <span className="small muted">Not working</span>}
                {hours.days[dow].map((r, i) => (
                  <div key={i} className="hours-range">
                    <input type="time" aria-label={`${DAYS[dow]} from`} value={r.start} onChange={(e) => e.target.value && setRange(dow, i, { start: e.target.value })} />
                    <span className="muted">to</span>
                    <input type="time" aria-label={`${DAYS[dow]} until`} value={r.end} onChange={(e) => e.target.value && setRange(dow, i, { end: e.target.value })} />
                    <button className="icon-btn" aria-label={`Remove ${DAYS[dow]} hours`} onClick={() => setDay(dow, hours.days[dow].filter((_, j) => j !== i))}>
                      <Icon name="close" size={16} />
                    </button>
                    {!validRange(r) && <span className="error">Ends before it starts</span>}
                  </div>
                ))}
              </div>
              <button className="chip" onClick={() => addRange(dow)}>
                <Icon name="plus" size={14} /> {hours.days[dow].length ? "Split" : "Add hours"}
              </button>
            </div>
          ))}
          <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => save({ days: hours.days.map((d, i) => (i >= 2 && i <= 5 ? hours.days[1] : d)) })}>
            Copy Monday to Tuesday–Friday
          </button>
        </>
      )}
    </div>
  );
}
