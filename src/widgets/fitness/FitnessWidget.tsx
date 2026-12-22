"use client";

import Link from "next/link";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icons";
import { useApi } from "@/lib/client";
import { dayName } from "@/lib/time";
import type { FitnessSummary } from "@/lib/coros-parse";

/** Short sleep duration: "7h 58min" -> "7h 58m". */
const short = (s?: string) => s?.replace(/min\b/, "m");

function FitnessStat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "good" | "warn" }) {
  return (
    <div className={`fit-stat ${tone ?? ""}`}>
      <span className="fit-label">{label}</span>
      <span className="fit-value">{value ?? "–"}</span>
      {sub && <span className="fit-sub">{sub}</span>}
    </div>
  );
}

/** The six headline numbers and the sleep stages bar, also used on the full page. */
export function FitnessStats({ data }: { data: FitnessSummary }) {
  const { sleep, hrv, recovery, load, day } = data;
  const hrvLow = hrv?.low !== undefined && hrv.avg < hrv.low;
  return (
    <>
      <div className="fit-stats">
        <FitnessStat label="Sleep" value={short(sleep?.asleep)} sub={sleep?.score !== undefined ? `Score ${sleep.score}` : undefined} />
        <FitnessStat
          label="Sleep HRV"
          value={hrv ? `${hrv.avg} ms` : undefined}
          sub={hrv?.low !== undefined ? `Normal ${hrv.low}–${hrv.high}` : hrv?.label}
          tone={hrv ? (hrvLow ? "warn" : "good") : undefined}
        />
        <FitnessStat label="Resting HR" value={data.restingHr ? `${data.restingHr}` : undefined} sub="bpm" />
        <FitnessStat
          label="Recovery"
          value={recovery ? `${recovery.percent}%` : undefined}
          sub={recovery?.level}
          tone={recovery ? (recovery.percent >= 70 ? "good" : recovery.percent < 40 ? "warn" : undefined) : undefined}
        />
        <FitnessStat label="Load" value={load?.shortTerm} sub={load?.comment ?? (load?.ratio !== undefined ? `Ratio ${load.ratio}` : undefined)} />
        <FitnessStat label="Steps" value={day ? day.steps.toLocaleString() : undefined} sub={day ? `${day.calories} kcal` : undefined} />
      </div>
      {sleep && (sleep.deep ?? sleep.light ?? sleep.rem) !== undefined && (
        <div className="fit-sleepbar" title="Deep / Light / REM / Awake">
          <i className="deep" style={{ flex: sleep.deep ?? 0 }} />
          <i className="light" style={{ flex: sleep.light ?? 0 }} />
          <i className="rem" style={{ flex: sleep.rem ?? 0 }} />
          <i className="awake" style={{ flex: sleep.awake ?? 0 }} />
        </div>
      )}
    </>
  );
}

/** COROS stats for the owner profile: sleep, HRV, resting HR, recovery, load, steps, workouts. */
export default function FitnessWidget() {
  const { data } = useApi<FitnessSummary>("/api/coros/summary", 15 * 60_000);
  if (!data) return <Card title="Fitness"><p className="muted small">Loading…</p></Card>;
  if (!data.connected) {
    return (
      <Card title="Fitness">
        <p className="muted small">COROS isn&apos;t connected yet.</p>
        <Link className="btn" href="/settings#fitness" style={{ alignSelf: "flex-start", marginTop: 8 }}>Set up in Settings</Link>
      </Card>
    );
  }
  return (
    <section className="card widget fitness">
      <header className="fit-head">
        <span className="fit-title"><Icon name="activity" size={16} /> Fitness</span>
        <span className="small muted">{data.error ? data.error : "COROS"}</span>
      </header>
      <FitnessStats data={data} />
      <div className="fit-lists">
        <div className="fit-list">
          <h3>Recent workouts</h3>
          {data.workouts.length === 0 && <p className="small muted">None in the last two weeks.</p>}
          {data.workouts.slice(0, 4).map((w, i) => (
            <div key={i} className="fit-row">
              <span className="fit-when small muted">{dayName(w.date, true)}</span>
              <span className="grow">{w.name}</span>
              <span className="small muted">
                {[w.distanceKm !== undefined ? `${w.distanceKm} km` : null, w.duration, w.avgHr ? `${w.avgHr} bpm` : null].filter(Boolean).join(" · ")}
              </span>
            </div>
          ))}
        </div>
        <div className="fit-list">
          <h3>Planned</h3>
          {data.planned.length === 0 ? <p className="small muted">Nothing scheduled this week.</p> : data.planned.map((l, i) => <div key={i} className="fit-row small">{l}</div>)}
        </div>
      </div>
    </section>
  );
}
