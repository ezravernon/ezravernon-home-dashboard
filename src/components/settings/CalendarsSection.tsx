"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useApp } from "../AppContext";
import { useCalendars } from "../calendar/useCalendar";
import { Icon } from "../Icons";
import { Select } from "../Select";
import { PROFILE_COLORS } from "../Avatar";

/** Rename, recolour, share or delete calendars. */
export function CalendarsSection() {
  const { profile, profiles } = useApp();
  const { calendars, reload } = useCalendars(profile);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [name, setName] = useState("");
  const owner = (id: string | null) => (id ? profiles.find((p) => p.id === id)?.name ?? "Profile" : "Shared");
  const patch = async (id: string, body: object) => {
    await api(`/api/calendars/${id}`, { method: "PATCH", body });
    reload();
  };

  return (
    <div className="stack">
      {calendars.map((c) => (
        <div key={c.id} className="list-row">
          <span className="cal-dot" style={{ background: c.color }} />
          <div className="grow">
            <strong>{c.name}</strong>
            <span className="small muted"> · {c.kind === "holidays" ? "Built in" : owner(c.profileId)}</span>
          </div>
          {!c.readOnly && (
            <div className="swatches small-swatches">
              {PROFILE_COLORS.map((col) => (
                <button key={col} className={`swatch ${col === c.color ? "on" : ""}`} style={{ background: col }} onClick={() => patch(c.id, { color: col })} aria-label="Colour" />
              ))}
            </div>
          )}
          {c.kind === "other" && (
            <>
              <Select
                ariaLabel="Who sees it"
                width={140}
                value={c.profileId ?? ""}
                onChange={(v) => patch(c.id, { profileId: v || null })}
                options={[{ value: "", label: "Shared" }, ...profiles.map((p) => ({ value: p.id, label: p.name }))]}
              />
              {confirm === c.id ? (
                <button
                  className="btn danger"
                  onClick={async () => {
                    await api(`/api/calendars/${c.id}`, { method: "DELETE" });
                    setConfirm(null);
                    reload();
                  }}
                >
                  Delete with its events
                </button>
              ) : (
                <button className="icon-btn" onClick={() => setConfirm(c.id)} aria-label="Delete"><Icon name="trash" /></button>
              )}
            </>
          )}
        </div>
      ))}
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          await api("/api/calendars", { body: { name } });
          setName("");
          reload();
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New calendar name" />
        <button className="btn" disabled={!name.trim()}>Add calendar</button>
      </form>
    </div>
  );
}
