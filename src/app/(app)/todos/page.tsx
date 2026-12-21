"use client";

import { useApp } from "@/components/AppContext";
import { TodoList, useTodos } from "@/components/TodoList";
import type { Profile } from "@/lib/db/schema";

export default function TodosPage() {
  const { profile } = useApp();
  return profile ? <Todos profile={profile} /> : null;
}

function Todos({ profile }: { profile: Profile }) {
  const { lists, add, toggle, remove } = useTodos(profile);
  return (
    <div className="todos-page">
      <section className="card todos-panel">
        <h2>{profile.name}&apos;s list</h2>
        <TodoList items={lists.personal} onToggle={toggle} onRemove={remove} onAdd={(t) => add(t, false)} placeholder="Add a to-do…" />
      </section>
      <section className="card todos-panel">
        <h2>Household</h2>
        <TodoList items={lists.household} onToggle={toggle} onRemove={remove} onAdd={(t) => add(t, true)} placeholder="Add for everyone…" />
      </section>
    </div>
  );
}
