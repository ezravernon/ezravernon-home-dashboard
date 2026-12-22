"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { normalizeHex } from "@/lib/color";
import type { CalendarInfo } from "@/lib/calendar-types";
import { useApp } from "../AppContext";
import { useCalendars } from "../calendar/useCalendar";
import { Icon } from "../Icons";
import { PROFILE_COLORS } from "../Avatar";

/** Add, rename, recolour, share or delete calendars. */
export function CalendarsSection() {
  const { profile, profiles } = useApp();
  const { calendars, reload } = useCalendars(profile);
  const [name, setName] = useState("");
  const [color, setColor] = useState(PROFILE_COLORS[7]);
  const [ownerId, setOwnerId] = useState("");
  const [error, setError] = useState("");

  async function run(action: () => Promise<unknown>) {
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
    await reload();
  }

  return (
    <div className="stack">
      {calendars.map((c) => (
        <CalendarRow
          key={c.id}
          calendar={c}
          owner={c.kind === "holidays" ? "Built in" : c.profileId ? (profiles.find((p) => p.id === c.profileId)?.name ?? "Profile") : "Shared"}
          profiles={profiles}
          onPatch={(body) => run(() => api(`/api/calendars/${c.id}`, { method: "PATCH", body }))}
          onDelete={() => run(() => api(`/api/calendars/${c.id}`, { method: "DELETE" }))}
        />
      ))}
      {error && <p className="error">{error}</p>}
      <form
        className="calendar-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          run(async () => {
            await api("/api/calendars", { body: { name, color, profileId: ownerId || null } });
            setName("");
          });
        }}
      >
        <strong>Add a calendar</strong>
        <div className="row">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Work, Errands, Projects…" aria-label="New calendar name" />
          <OwnerSelect value={ownerId} profiles={profiles} onChange={setOwnerId} />
          <button className="btn primary" disabled={!name.trim()}>Add</button>
        </div>
        <ColorPicker value={color} onChange={setColor} />
      </form>
    </div>
  );
}

function CalendarRow({
  calendar: c,
  owner,
  profiles,
  onPatch,
  onDelete,
}: {
  calendar: CalendarInfo;
  owner: string;
  profiles: Array<{ id: string; name: string }>;
  onPatch: (body: object) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState(c.name);
  const rename = () => {
    if (name.trim() && name.trim() !== c.name) onPatch({ name: name.trim() });
    else setName(c.name);
  };
  const editable = c.kind === "other";

  return (
    <div className="calendar-row">
      <div className="row">
        <span className="cal-dot" style={{ background: c.color }} />
        <div className="grow">
          <strong>{c.name}</strong>
          <span className="small muted"> · {owner}</span>
        </div>
        {c.kind !== "holidays" && (
          <button className={`icon-btn ${editing ? "on" : ""}`} onClick={() => setEditing(!editing)} aria-label={`Edit ${c.name}`}>
            <Icon name="edit" />
          </button>
        )}
      </div>
      {editing && (
        <div className="stack calendar-edit">
          <ColorPicker value={c.color} onChange={(color) => onPatch({ color })} />
          {editable && (
            <div className="row">
              <input value={name} aria-label="Calendar name" onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
              <OwnerSelect value={c.profileId ?? ""} profiles={profiles} onChange={(id) => onPatch({ profileId: id || null })} />
              {confirm ? (
                <>
                  <button className="btn danger" onClick={onDelete}>{c.google ? "Remove here (stays in Google)" : "Delete with its events"}</button>
                  <button className="btn" onClick={() => setConfirm(false)}>Keep</button>
                </>
              ) : (
                <button className="icon-btn" onClick={() => setConfirm(true)} aria-label={`Delete ${c.name}`}><Icon name="trash" /></button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function OwnerSelect({ value, profiles, onChange }: { value: string; profiles: Array<{ id: string; name: string }>; onChange: (id: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 150, flex: "none" }} aria-label="Who sees it">
      <option value="">Shared</option>
      {profiles.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  );
}

/** Preset swatches plus any hex colour, typed or picked. */
function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  // What's being typed; null shows the saved colour.
  const [draft, setDraft] = useState<string | null>(null);
  const hex = draft === null ? value : normalizeHex(draft);
  const commit = () => {
    if (draft !== null && hex && hex !== value) onChange(hex);
    setDraft(null);
  };
  return (
    <div className="color-picker">
      {PROFILE_COLORS.map((c) => (
        <button type="button" key={c} className={`swatch ${c === value ? "on" : ""}`} style={{ background: c }} onClick={() => onChange(c)} aria-label={`Colour ${c}`} />
      ))}
      <label className="color-well" style={{ background: hex ?? value }} title="Pick any colour">
        {/* Saved on blur: the system picker fires a change for every step of a drag. */}
        <input type="color" value={hex ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={commit} aria-label="Pick any colour" />
      </label>
      <input
        className={`hex-input ${hex ? "" : "invalid"}`}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          e.currentTarget.blur();
        }}
        aria-label="Hex colour"
        spellCheck={false}
        autoCapitalize="off"
        maxLength={7}
      />
    </div>
  );
}
