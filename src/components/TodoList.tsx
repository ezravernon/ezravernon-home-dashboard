"use client";

import { useState } from "react";
import { Icon } from "./Icons";
import { api, useApi } from "@/lib/client";
import type { Profile, Todo } from "@/lib/db/schema";

type Lists = { household: Todo[]; personal: Todo[] };

/** Data for both lists, with optimistic add / tick / delete. */
export function useTodos(profile: Profile) {
  const { data, setData, reload } = useApi<Lists>(`/api/todos?profile=${profile.id}`, 2 * 60_000);
  const lists = data ?? { household: [], personal: [] };
  const key = (t: { profileId: string | null }) => (t.profileId ? "personal" : "household");

  async function add(text: string, shared: boolean) {
    const row = await api<Todo>("/api/todos", { body: { text, profileId: shared ? null : profile.id } });
    setData((d) => {
      const cur = d ?? { household: [], personal: [] };
      return { ...cur, [key(row)]: [...cur[key(row)], row] };
    });
  }
  async function toggle(t: Todo) {
    setData((d) => d && { ...d, [key(t)]: d[key(t)].map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)) });
    await api(`/api/todos/${t.id}`, { method: "PATCH", body: { done: !t.done } });
  }
  async function remove(t: Todo) {
    setData((d) => d && { ...d, [key(t)]: d[key(t)].filter((x) => x.id !== t.id) });
    await api(`/api/todos/${t.id}`, { method: "DELETE" });
  }
  return { lists, add, toggle, remove, reload, loaded: !!data };
}

export function TodoList({
  items,
  onToggle,
  onRemove,
  onAdd,
  placeholder,
}: {
  items: Todo[];
  onToggle: (t: Todo) => void;
  onRemove: (t: Todo) => void;
  onAdd: (text: string) => Promise<void>;
  placeholder: string;
}) {
  const [text, setText] = useState("");
  return (
    <div className="todo-list">
      <form
        className="todo-add"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const t = text;
          setText("");
          await onAdd(t);
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} enterKeyHint="done" />
        <button className="icon-btn" disabled={!text.trim()} aria-label="Add"><Icon name="plus" /></button>
      </form>
      <div className="scroll todo-items">
        {items.length === 0 && <p className="muted small todo-empty">All clear ✨</p>}
        {items.map((t) => (
          <div key={t.id} className={`todo ${t.done ? "done" : ""}`}>
            <button className="todo-check" onClick={() => onToggle(t)} aria-label={t.done ? "Mark not done" : "Mark done"}>
              {t.done && <Icon name="check" size={16} />}
            </button>
            <span className="todo-text" onClick={() => onToggle(t)}>{t.text}</span>
            <button className="todo-remove" onClick={() => onRemove(t)} aria-label="Delete"><Icon name="close" size={16} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
