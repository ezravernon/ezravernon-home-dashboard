"use client";

import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { Icon } from "@/components/Icons";
import { PageHead } from "@/components/PageHead";
import { TOP, useGoals } from "@/components/useGoals";
import type { Goal, Profile } from "@/lib/db/schema";

export default function GoalsPage() {
  const { profile } = useApp();
  return profile ? <Goals key={profile.id} profile={profile} /> : null;
}

function Goals({ profile }: { profile: Profile }) {
  const { goals, loaded, add, toggle, remove, move } = useGoals(profile);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await add(text);
      setText("");
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const row = (g: Goal, i: number) => (
    <div key={g.id} className="goal">
      <button className="goal-rank" onClick={() => toggle(g)} aria-label={`Finish “${g.text}”`}>{i + 1}</button>
      <span className="goal-text">{g.text}</span>
      <button className="icon-btn" disabled={i === 0} onClick={() => move(g, -1)} aria-label="Move up"><Icon name="up" /></button>
      <button className="icon-btn" disabled={i === goals.open.length - 1} onClick={() => move(g, 1)} aria-label="Move down"><Icon name="down" /></button>
      <button className="icon-btn" onClick={() => remove(g)} aria-label="Delete"><Icon name="trash" /></button>
    </div>
  );

  return (
    <div className="page">
      <PageHead title={`${profile.name}'s goals`} />
      <form className="row goal-add" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a goal…" maxLength={200} enterKeyHint="done" />
        <button className="btn primary" disabled={!text.trim()}>Add</button>
      </form>
      {error && <p className="error">{error}</p>}
      <section className="card settings-section">
        <h2>Top three</h2>
        {loaded && !goals.open.length && <p className="muted">No goals yet. The first three you add show on Home.</p>}
        <div>{goals.open.slice(0, TOP).map(row)}</div>
      </section>
      {goals.open.length > TOP && (
        <section className="card settings-section">
          <h2>Next</h2>
          <div>{goals.open.slice(TOP).map((g, i) => row(g, i + TOP))}</div>
        </section>
      )}
      {goals.done.length > 0 && (
        <section className="card settings-section">
          <h2>Finished</h2>
          <div>
            {goals.done.map((g) => (
              <div key={g.id} className="goal finished">
                <button className="goal-rank" onClick={() => toggle(g)} aria-label={`Reopen “${g.text}”`}><Icon name="check" size={18} /></button>
                <span className="goal-text">{g.text}</span>
                <button className="icon-btn" onClick={() => remove(g)} aria-label="Delete"><Icon name="trash" /></button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
