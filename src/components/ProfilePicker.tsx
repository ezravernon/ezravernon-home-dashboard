"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useApp } from "./AppContext";
import { Avatar, PROFILE_COLORS, photoUrl } from "./Avatar";
import { Icon } from "./Icons";
import { PhotoCropper } from "./PhotoCropper";
import { api } from "@/lib/client";
import { morphFromOrigin } from "@/lib/morph";
import type { Profile } from "@/lib/db/schema";

/** Netflix-style "Who's here?" screen. Tap a profile, no PIN. */
export function ProfilePicker() {
  const { pickerOpen, profilesLoaded } = useApp();
  return pickerOpen && profilesLoaded ? <PickerScreen /> : null;
}

function PickerScreen() {
  const { profiles, profile, selectProfile, setPickerOpen, reloadProfiles } = useApp();
  const [adding, setAdding] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  // Grows out of the profile picture that was tapped.
  useLayoutEffect(() => {
    const animation = morphFromOrigin(screen.current!);
    return () => animation?.cancel();
  }, []);

  return (
    <div className="picker" ref={screen}>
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
  /** undefined = leave as is, null = remove, string = new picture (data URL). */
  const [photo, setPhoto] = useState<string | null | undefined>();
  const [cropping, setCropping] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const shownPhoto = photo === undefined ? photoUrl(existing ?? {}) : photo;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function stopCropping() {
    if (cropping) URL.revokeObjectURL(cropping);
    setCropping(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = { name, color, emoji: emoji.trim() || null, isOwner };
      let saved = existing
        ? await api<Profile>(`/api/profiles/${existing.id}`, { method: "PATCH", body: payload })
        : await api<Profile>("/api/profiles", { body: payload });
      if (photo) {
        try {
          saved = await api<Profile>(`/api/profiles/${saved.id}/photo`, { method: "PUT", body: { image: photo } });
        } catch (err) {
          // A new profile already exists at this point; saving again would add it twice.
          if (existing) throw err;
        }
      } else if (photo === null && existing?.photoVersion) {
        saved = await api<Profile>(`/api/profiles/${saved.id}/photo`, { method: "DELETE" });
      }
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (cropping) {
    return (
      <div className="card profile-form">
        <PhotoCropper
          src={cropping}
          onCancel={stopCropping}
          onDone={(image) => {
            setPhoto(image);
            stopCropping();
          }}
        />
      </div>
    );
  }

  return (
    <form className="card profile-form" onSubmit={save}>
      <div className="row center">
        <button type="button" className="photo-btn" onClick={() => fileInput.current?.click()} aria-label="Choose photo">
          <Avatar profile={{ name: name || "?", color, emoji: emoji.trim() || null }} photo={shownPhoto} size={84} />
        </button>
        <div className="stack">
          <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" size={16} /> {shownPhoto ? "Change photo" : "Add photo"}
          </button>
          {shownPhoto && <button type="button" className="chip" onClick={() => setPhoto(null)}>Remove photo</button>}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so the same file can be picked again
            if (file) setCropping(URL.createObjectURL(file));
          }}
        />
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
