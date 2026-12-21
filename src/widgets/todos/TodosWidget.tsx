"use client";

import { useState } from "react";
import { TodoList, useTodos } from "@/components/TodoList";
import type { WidgetProps } from "../types";
import type { Todo } from "@/lib/db/schema";

/** Personal and household lists: side by side when wide, as tabs when narrow. */
export default function TodosWidget({ profile, placement }: WidgetProps) {
  const { lists, add, toggle, remove } = useTodos(profile);
  const [tab, setTab] = useState<"personal" | "household">("personal");
  const wide = placement.w >= 7;
  const open = (l: Todo[]) => l.filter((t) => !t.done).length;
  const list = (which: "personal" | "household") => (
    <TodoList
      items={lists[which]}
      onToggle={toggle}
      onRemove={remove}
      onAdd={(text) => add(text, which === "household")}
      placeholder={which === "household" ? "Add for the household…" : `Add for ${profile.name}…`}
    />
  );
  return (
    <section className="card widget todos-widget">
      <header className="card-head">
        <h2>To-dos</h2>
        {!wide && (
          <div className="segmented">
            <button className={tab === "personal" ? "on" : ""} onClick={() => setTab("personal")}>
              {profile.name} {open(lists.personal) ? `· ${open(lists.personal)}` : ""}
            </button>
            <button className={tab === "household" ? "on" : ""} onClick={() => setTab("household")}>
              Home {open(lists.household) ? `· ${open(lists.household)}` : ""}
            </button>
          </div>
        )}
      </header>
      <div className={`card-body ${wide ? "todo-columns" : ""}`}>
        {wide ? (
          <>
            <div><div className="todo-col-title small muted">{profile.name}</div>{list("personal")}</div>
            <div><div className="todo-col-title small muted">Household</div>{list("household")}</div>
          </>
        ) : (
          list(tab)
        )}
      </div>
    </section>
  );
}
