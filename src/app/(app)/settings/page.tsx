"use client";

import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { Avatar } from "@/components/Avatar";
import { Icon } from "@/components/Icons";
import { ProfileForm } from "@/components/ProfilePicker";
import { Select } from "@/components/Select";
import { api } from "@/lib/client";
import type { HouseholdSettings } from "@/lib/settings";
import { CalendarsSection } from "@/components/settings/CalendarsSection";
import { WorkingHoursSection } from "@/components/settings/WorkingHoursSection";
import { GoogleSection } from "@/components/settings/GoogleSection";
import { ImportSection } from "@/components/settings/ImportSection";
import { SpotifySection } from "@/components/settings/SpotifySection";
import { FitnessSection } from "@/components/settings/FitnessSection";
import { Suspense } from "react";

/**
 * Settings sections. Later features add their own section component to SECTIONS.
 */
const SECTIONS: Array<{ id: string; title: string; Component: () => React.ReactNode }> = [
  { id: "profiles", title: "Profiles", Component: ProfilesSection },
  { id: "calendars", title: "Calendars", Component: CalendarsSection },
  { id: "working-hours", title: "Working hours", Component: WorkingHoursSection },
  { id: "google", title: "Google Calendar", Component: () => <Suspense><GoogleSection /></Suspense> },
  { id: "import", title: "Import a calendar file", Component: ImportSection },
  { id: "spotify", title: "Spotify", Component: () => <Suspense><SpotifySection /></Suspense> },
  { id: "fitness", title: "Fitness (COROS)", Component: () => <Suspense><FitnessSection /></Suspense> },
  { id: "display", title: "Display", Component: DisplaySection },
  { id: "account", title: "Household login", Component: AccountSection },
];

export default function SettingsPage() {
  return (
    <div className="page settings">
      {SECTIONS.map(({ id, title, Component }) => (
        <section key={id} className="card settings-section" id={id}>
          <h2>{title}</h2>
          <Component />
        </section>
      ))}
    </div>
  );
}

function ProfilesSection() {
  const { profiles, profile: current, reloadProfiles, selectProfile } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function remove(id: string) {
    await api(`/api/profiles/${id}`, { method: "DELETE" });
    if (current?.id === id) selectProfile(null);
    setConfirmDelete(null);
    await reloadProfiles();
  }

  return (
    <div className="stack">
      {profiles.map((p) =>
        editing === p.id ? (
          <ProfileForm
            key={p.id}
            existing={p}
            onCancel={() => setEditing(null)}
            onSaved={async () => {
              setEditing(null);
              await reloadProfiles();
            }}
          />
        ) : (
          <div key={p.id} className="list-row">
            <Avatar profile={p} size={36} />
            <div className="grow">
              <strong>{p.name}</strong>
              {p.isOwner && <span className="badge">Owner</span>}
              {current?.id === p.id && <span className="badge soft">On this iPad</span>}
            </div>
            {confirmDelete === p.id ? (
              <>
                <span className="small muted">Delete profile, its calendar and to-dos?</span>
                <button className="btn danger" onClick={() => remove(p.id)}>Delete</button>
                <button className="btn" onClick={() => setConfirmDelete(null)}>Keep</button>
              </>
            ) : (
              <>
                <button className="icon-btn" onClick={() => setEditing(p.id)} aria-label="Edit"><Icon name="edit" /></button>
                <button className="icon-btn" onClick={() => setConfirmDelete(p.id)} aria-label="Delete"><Icon name="trash" /></button>
              </>
            )}
          </div>
        ),
      )}
      {current && (
        <p className="small muted">
          Tip: tap the clock in the header to switch {current.name}&apos;s clock between 12 and 24 hours. Hold any
          widget on Home to move, resize, add or remove widgets.
        </p>
      )}
    </div>
  );
}

function DisplaySection() {
  const { settings, updateSettings } = useApp();
  const set = <K extends keyof HouseholdSettings>(k: K, v: HouseholdSettings[K]) => updateSettings({ [k]: v });
  return (
    <div className="form-grid">
      <label>
        Light / dark
        <Select
          ariaLabel="Light or dark"
          value={settings.themeMode}
          onChange={(v) => set("themeMode", v as HouseholdSettings["themeMode"])}
          options={[
            { value: "auto", label: "Automatic (sunrise / sunset)" },
            { value: "light", label: "Always light" },
            { value: "dark", label: "Always dark" },
          ]}
        />
      </label>
      <label>
        Dim the screen from
        <input type="time" value={settings.dimStart} onChange={(e) => set("dimStart", e.target.value)} />
      </label>
      <label>
        until
        <input type="time" value={settings.dimEnd} onChange={(e) => set("dimEnd", e.target.value)} />
      </label>
      <label>
        Night dimming ({Math.round(settings.dimLevel * 100)}%)
        <input
          type="range"
          min={0}
          max={0.95}
          step={0.05}
          value={settings.dimLevel}
          onChange={(e) => set("dimLevel", Number(e.target.value))}
        />
      </label>
      <label>
        Morning banner at
        <input type="time" value={settings.bannerTime} onChange={(e) => set("bannerTime", e.target.value)} />
      </label>
    </div>
  );
}

function AccountSection() {
  return (
    <div className="row">
      <p className="muted grow small">
        Everyone shares one household password (set as HOUSEHOLD_PASSWORD in Vercel). Changing it there signs out every
        device.
      </p>
      <button
        className="btn"
        onClick={async () => {
          await api("/api/auth/logout", { method: "POST" });
          window.location.assign("/login");
        }}
      >
        <Icon name="logout" size={16} /> Sign out
      </button>
    </div>
  );
}
