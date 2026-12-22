"use client";

import Link from "next/link";
import { useApp } from "@/components/AppContext";
import { PageHead } from "@/components/PageHead";
import { useApi } from "@/lib/client";
import type { FitnessSummary } from "@/lib/coros-parse";
import { longDate } from "@/lib/time";
import { FitnessStats } from "@/widgets/fitness/FitnessWidget";

export default function FitnessPage() {
  const { profile } = useApp();
  if (!profile) return null;
  // Fitness belongs to the owner, like the widget.
  if (!profile.isOwner) return <div className="page"><PageHead title="Fitness" /><p className="muted">Fitness shows on the owner&apos;s profile only.</p></div>;
  return <Fitness />;
}

function Fitness() {
  const { data } = useApi<FitnessSummary>("/api/coros/summary", 15 * 60_000);
  if (!data?.connected) {
    return (
      <div className="page">
        <PageHead title="Fitness" />
        <p className="muted">{data ? "COROS isn't connected yet." : "Loading…"}</p>
        {data && <Link className="btn" href="/settings#fitness" style={{ alignSelf: "flex-start" }}>Set up in Settings</Link>}
      </div>
    );
  }
  const { sleep, workouts, planned } = data;
  const stages = sleep ? ([["Deep", sleep.deep], ["Light", sleep.light], ["REM", sleep.rem], ["Awake", sleep.awake]] as const).filter(([, v]) => v !== undefined) : [];
  return (
    <div className="page fitness-page">
      <PageHead title="Fitness">{data.error && <span className="small muted">{data.error}</span>}</PageHead>
      <section className="card settings-section">
        <FitnessStats data={data} />
        {stages.length > 0 && (
          <div className="fit-legend small muted">
            {stages.map(([label, v]) => <span key={label}><i className={label.toLowerCase()} /> {label} {v}%</span>)}
          </div>
        )}
      </section>
      <div className="fit-page-lists">
        <section className="card settings-section">
          <h2>Recent workouts</h2>
          <div>
            {!workouts.length && <p className="muted">None in the last two weeks.</p>}
            {workouts.map((w, i) => (
              <div key={i} className="list-row">
                <div className="grow">
                  <strong>{w.name}</strong>
                  <div className="small muted">{longDate(w.date)}</div>
                </div>
                <span className="small muted">
                  {[w.distanceKm !== undefined && `${w.distanceKm} km`, w.duration, w.pace, w.avgHr && `${w.avgHr} bpm`, w.calories && `${w.calories} kcal`].filter(Boolean).join(" · ")}
                </span>
              </div>
            ))}
          </div>
        </section>
        <section className="card settings-section">
          <h2>Planned</h2>
          <div>
            {!planned.length && <p className="muted">Nothing scheduled this week.</p>}
            {planned.map((l, i) => <div key={i} className="list-row">{l}</div>)}
          </div>
        </section>
      </div>
    </div>
  );
}
