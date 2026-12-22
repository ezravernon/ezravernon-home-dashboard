"use client";

import { Icon } from "@/components/Icons";
import { TOP, useGoals } from "@/components/useGoals";
import type { WidgetProps } from "../types";

/** The profile's top three goals. Tap a number to finish one; the next goal moves up. */
export default function GoalsWidget({ profile }: WidgetProps) {
  const { goals, loaded, toggle } = useGoals(profile);
  const top = goals.open.slice(0, TOP);
  return (
    <section className="card widget goals">
      <header className="goals-head">
        <h2><Icon name="target" size={16} /> Goals</h2>
        {goals.open.length > TOP && <span className="small muted">+{goals.open.length - TOP} more</span>}
      </header>
      <ol className="goals-top">
        {top.map((g, i) => (
          <li key={g.id}>
            <button className="goal-rank" onClick={() => toggle(g)} aria-label={`Finish “${g.text}”`}>{i + 1}</button>
            <span className="goal-text">{g.text}</span>
          </li>
        ))}
        {loaded && !top.length && <li className="muted">Tap to set your top three goals.</li>}
      </ol>
    </section>
  );
}
