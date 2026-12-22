"use client";

import { api, useApi } from "@/lib/client";
import type { Goal, Profile } from "@/lib/db/schema";

type Goals = { open: Goal[]; done: Goal[] };
const NONE: Goals = { open: [], done: [] };

export const TOP = 3;

/** The profile's goals in priority order, with optimistic changes. */
export function useGoals(profile: Profile) {
  const { data, setData, reload } = useApi<Goals>(`/api/goals?profile=${profile.id}`, 5 * 60_000);
  const goals = data ?? NONE;

  /** Show the change at once; if saving fails, go back to what the server has. */
  async function change(next: (g: Goals) => Goals, save: () => Promise<unknown>) {
    setData((g) => next(g ?? NONE));
    try {
      await save();
    } catch {
      await reload();
    }
  }

  async function add(text: string) {
    const row = await api<Goal>("/api/goals", { body: { text, profileId: profile.id } });
    setData((g) => ({ ...(g ?? NONE), open: [...(g ?? NONE).open, row] }));
  }
  const toggle = (goal: Goal) => {
    const flipped = { ...goal, done: !goal.done };
    return change(
      (g) => {
        const open = g.open.filter((x) => x.id !== goal.id);
        const done = g.done.filter((x) => x.id !== goal.id);
        return flipped.done ? { open, done: [flipped, ...done] } : { open: [...open, flipped].sort((a, b) => a.sort - b.sort), done };
      },
      () => api(`/api/goals/${goal.id}`, { method: "PATCH", body: { done: flipped.done } }),
    );
  };
  const remove = (goal: Goal) =>
    change(
      (g) => ({ open: g.open.filter((x) => x.id !== goal.id), done: g.done.filter((x) => x.id !== goal.id) }),
      () => api(`/api/goals/${goal.id}`, { method: "DELETE" }),
    );
  /** Move an open goal one place up (-1) or down (1). */
  const move = (goal: Goal, by: -1 | 1) => {
    const list = goals.open.filter((x) => x.id !== goal.id);
    list.splice(goals.open.findIndex((x) => x.id === goal.id) + by, 0, goal);
    const open = list.map((g, sort) => ({ ...g, sort }));
    return change(
      (g) => ({ ...g, open }),
      () => api("/api/goals", { method: "PUT", body: { profileId: profile.id, ids: open.map((g) => g.id) } }),
    );
  };

  return { goals, loaded: !!data, add, toggle, remove, move };
}
