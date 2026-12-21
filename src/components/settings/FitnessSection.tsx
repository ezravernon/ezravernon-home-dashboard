"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { api, useApi } from "@/lib/client";
import type { FitnessSummary } from "@/lib/coros-parse";

export function FitnessSection() {
  const { profiles } = useApp();
  const { data, reload, setData } = useApi<FitnessSummary>("/api/coros/summary", 10 * 60_000);
  const [busy, setBusy] = useState(false);
  const status = useSearchParams().get("coros");
  const owner = profiles.find((p) => p.isOwner);
  if (!data) return <p className="muted small">Checking…</p>;
  return (
    <div className="stack">
      <div className="row">
        <p className="grow small">
          {data.connected
            ? `Connected to COROS.${data.updatedAt ? ` Last updated ${new Date(data.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : ""}`
            : "Not connected. Sign in with your COROS account once; the dashboard keeps the connection."}
          {data.error && <span className="error"> {data.error}</span>}
          {status === "failed" && <span className="error"> COROS sign-in didn&apos;t complete. Try again.</span>}
        </p>
        {data.connected ? (
          <>
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try { setData(await api<FitnessSummary>("/api/coros/summary?fresh=1")); } finally { setBusy(false); }
              }}
            >
              {busy ? "Refreshing…" : "Refresh now"}
            </button>
            <button className="btn" onClick={async () => { await api("/api/coros/disconnect", { method: "POST" }); reload(); }}>
              Disconnect
            </button>
          </>
        ) : (
          <a className="btn primary" href="/api/coros/login">Connect COROS</a>
        )}
      </div>
      <p className="small muted">
        The Fitness widget is only offered to the owner profile{owner ? ` (${owner.name})` : ""}. Set the owner under
        Profiles.
      </p>
    </div>
  );
}
