"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, useApi } from "@/lib/client";
import type { CalendarInfo } from "@/lib/calendar-types";
import type { GoogleCalendarInfo, GoogleLink } from "@/lib/google/types";
import type { SyncStatus } from "@/lib/google/sync";
import { formatTime, longDate, toWall } from "@/lib/time";
import { useApp } from "../AppContext";
import { Select } from "../Select";
import { CALENDAR_CHANGED, useCalendars } from "../calendar/useCalendar";

type Status = SyncStatus & { configured: boolean; connection: "connected" | "expired" | "none" };

/** Connect Google Calendar and choose which calendars sync. */
export function GoogleSection() {
  const { profile } = useApp();
  const { data: status, reload } = useApi<Status>("/api/google/status", 60_000);
  const failed = useSearchParams().get("google") === "failed";
  if (!status) return <p className="muted small">Checking…</p>;
  if (!status.configured) {
    return (
      <p className="small muted">
        Google app keys aren&apos;t set yet. Follow “Google Calendar” in <code>docs/setup.md</code>, then add <code>GOOGLE_CLIENT_ID</code> and{" "}
        <code>GOOGLE_CLIENT_SECRET</code> in Vercel.
      </p>
    );
  }
  const at = status.lastSync ? toWall(new Date(status.lastSync)) : null;
  return (
    <div className="stack">
      <div className="row">
        <p className="grow small">
          {status.connection === "none" && "Not connected."}
          {status.connection === "expired" && <span className="error">The Google sign-in has expired. Connect again to keep syncing.</span>}
          {status.connection === "connected" &&
            (at ? `Connected. Last synced ${longDate(at)} at ${formatTime(at, !!profile?.settings.clock24h)}.` : "Connected. Choose what to sync below.")}
          {failed && status.connection !== "connected" && <span className="error"> Google sign-in didn&apos;t complete. Try again and allow both calendar permissions.</span>}
        </p>
        {status.connection === "connected" ? (
          <button
            className="btn"
            onClick={async () => {
              await api("/api/google/disconnect", { method: "POST" });
              reload();
            }}
          >
            Disconnect
          </button>
        ) : (
          <a className="btn primary" href="/api/google/login">Connect Google</a>
        )}
      </div>
      {status.connection === "connected" && status.error && <p className="error">{status.error}</p>}
      {status.connection === "connected" && <LinkEditor onSynced={reload} />}
      {status.problems.map((p, i) => (
        <p key={i} className="small muted">{p}</p>
      ))}
    </div>
  );
}

/** What a Google calendar probably belongs with, before anything is saved. */
function suggest(g: GoogleCalendarInfo, all: GoogleCalendarInfo[], calendars: CalendarInfo[], profileId?: string): string {
  if (g.linkedTo) return g.linkedTo;
  // After the first setup, a calendar that isn't linked was left out on purpose. Holidays are built in.
  if (all.some((c) => c.linkedTo) || /holiday/i.test(g.name)) return "skip";
  const free = calendars.filter((c) => !c.readOnly && !c.google);
  const match = g.primary
    ? free.find((c) => c.kind === "personal" && c.profileId === profileId)
    : free.find((c) => c.kind === "other" && c.name.trim().toLowerCase() === g.name.trim().toLowerCase());
  return match?.id ?? "new";
}

function LinkEditor({ onSynced }: { onSynced: () => void }) {
  const { profile, profiles } = useApp();
  const { data: list, error: loadError, reload } = useApi<GoogleCalendarInfo[]>("/api/google/calendars", 30 * 60_000);
  const { calendars } = useCalendars(profile);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (loadError && !list) return <p className="error">{loadError}</p>;
  if (!list || !calendars.length) return <p className="muted small">Loading your Google calendars…</p>;

  const owner = profiles.find((p) => p.isOwner) ?? profile;
  const target = (g: GoogleCalendarInfo) => choices[g.id] ?? suggest(g, list, calendars, owner?.id);
  const changed = list.some((g) => target(g) !== (g.linkedTo ?? "skip"));

  async function save() {
    setBusy(true);
    setMessage("Syncing… the first time can take a few minutes.");
    try {
      const links: GoogleLink[] = list!.map((g) => ({ googleId: g.id, target: target(g) }));
      if (changed) await api("/api/google/calendars", { method: "PUT", body: { links, profileId: owner?.id } });
      await api("/api/google/sync?now=1", { method: "POST" });
      setChoices({});
      setMessage("");
    } catch (e) {
      setMessage((e as Error).message);
    }
    await reload();
    window.dispatchEvent(new Event(CALENDAR_CHANGED));
    onSynced();
    setBusy(false);
  }

  return (
    <div className="stack">
      <p className="small muted">
        Changes go both ways. Events you imported earlier are matched up, not copied. Leaving a calendar out never deletes anything.
      </p>
      {list.map((g) => (
        <div key={g.id} className="list-row">
          <span className="cal-dot" style={{ background: g.color }} />
          <div className="grow">
            <strong>{g.name}</strong>
            <span className="small muted">{g.primary ? " · Main calendar" : ""}{g.readOnly ? " · View only" : ""}</span>
          </div>
          <Select
            value={target(g)}
            disabled={busy}
            width={260}
            ariaLabel={`Sync ${g.name} with`}
            onChange={(value) => setChoices((c) => ({ ...c, [g.id]: value }))}
            options={[
              { value: "skip", label: "Don't sync" },
              ...(g.linkedTo ? [] : [{ value: "new", label: `New calendar “${g.name}”`, color: g.color }]),
              // A view-only calendar would make the household or a personal calendar view-only too.
              ...calendars.filter((c) => (g.readOnly ? c.kind === "other" : c.kind !== "holidays")).map((c) => ({ value: c.id, label: c.name, color: c.color })),
            ]}
          />
        </div>
      ))}
      <div className="row">
        <p className="grow small muted">{message}</p>
        <button className="btn primary" disabled={busy} onClick={save}>{changed ? "Save and sync" : "Sync now"}</button>
      </div>
    </div>
  );
}
