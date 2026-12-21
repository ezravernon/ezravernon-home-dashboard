"use client";

import { useState } from "react";
import { useApp } from "./AppContext";
import { Avatar, PROFILE_COLORS } from "./Avatar";
import { Icon } from "./Icons";
import { api } from "@/lib/client";
import type { Profile } from "@/lib/db/schema";

/** Netflix-style "Who's here?" screen. Tap a profile, no PIN. */
export function ProfilePicker() {
  const { profiles, profile, selectProfile, pickerOpen, setPickerOpen, reloadProfiles, profilesLoaded } = useApp();
  const [adding, setAdding] = useState(false);
  if (!pickerOpen || !profilesLoaded) return null;

  return (
    <div className="picker">
      {profile && (
        <button className="icon-btn picker-close" onClick={() => setPickerOpen(false)} aria-label="Close">
          <Icon name="close" />
        </button>
      )}
      <h1>{profiles.length ? "Who's here?" : "Welcome home"}</h1>
      {!profiles.length && !adding && <p className="muted">Add the first profile to get started.</p>}
      {adding ? (
        <ProfileForm
          onCancel={profiles.length ? () => setAdding(false) : undefined}
          onSaved={async (p) => {
            await reloadProfiles();
            setAdding(false);
            selectProfile(p.id);
          }}
          suggestOwner={!profiles.length}
        />
      ) : (
        <div className="picker-grid">
          {profiles.map((p) => (
            <button key={p.id} className="picker-item" onClick={() => selectProfile(p.id)}>
              <Avatar profile={p} size={120} />
              <span>{p.name}</span>
            </button>
          ))}
          <button className="picker-item" onClick={() => setAdding(true)}>
            <span className="avatar add" style={{ width: 120, height: 120 }}>
              <Icon name="plus" size={44} />
            </span>
            <span>Add profile</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function ProfileForm({
  existing,
  onSaved,
  onCancel,
  suggestOwner,
}: {
  existing?: Profile;
  onSaved: (p: Profile) => void;
  onCancel?: () => void;
  suggestOwner?: boolean;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [color, setColor] = useState(existing?.color ?? PROFILE_COLORS[0]);
  const [emoji, setEmoji] = useState(existing?.emoji ?? "");
  const [isOwner, setIsOwner] = useState(existing?.isOwner ?? !!suggestOwner);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = { name, color, emoji: emoji.trim() || null, isOwner };
      const saved = existing
        ? await api<Profile>(`/api/profiles/${existing.id}`, { method: "PATCH", body: payload })
        : await api<Profile>("/api/profiles", { body: payload });
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="card profile-form" onSubmit={save}>
      <div className="row center">
        <Avatar profile={{ name: name || "?", color, emoji: emoji.trim() || null }} size={72} />
      </div>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Name" />
      </label>
      <label>
        Emoji (optional)
        <input value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="e.g. 🦊" maxLength={4} />
      </label>
      <div className="swatches">
        {PROFILE_COLORS.map((c) => (
          <button
            type="button"
            key={c}
            className={`swatch ${c === color ? "on" : ""}`}
            style={{ background: c }}
            onClick={() => setColor(c)}
            aria-label={`Colour ${c}`}
          />
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={isOwner} onChange={(e) => setIsOwner(e.target.checked)} />
        This is the owner&apos;s profile (shows fitness stats)
      </label>
      {error && <p className="error">{error}</p>}
      <div className="row end">
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className="btn primary" disabled={busy || !name.trim()}>
          {existing ? "Save" : "Add profile"}
        </button>
      </div>
    </form>
  );
}
