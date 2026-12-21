"use client";

import { useState } from "react";
import { useApp } from "./AppContext";
import { Icon } from "./Icons";
import { MorningBanner } from "./MorningBanner";
import type { Profile, WidgetPlacement } from "@/lib/db/schema";
import { GRID_COLS, GRID_ROWS, WIDGETS, findSpot, newPlacementId, overlaps, widgetMeta } from "@/widgets/catalog";
import { WIDGET_COMPONENTS } from "@/widgets/registry";

/** The profile's home screen: widgets on a 12 x 6 grid, with a tap-based layout editor. */
export function HomeGrid() {
  const { profile, updateProfile } = useApp();
  const [editing, setEditing] = useState(false);
  if (!profile) return null;

  const layout = profile.layout.filter((p) => WIDGET_COMPONENTS[p.type] && widgetMeta(p.type));
  const save = (next: WidgetPlacement[]) => updateProfile(profile.id, { layout: next });

  return (
    <div className="home">
      <MorningBanner />
      <div className={`grid ${editing ? "editing" : ""}`} style={{ "--cols": GRID_COLS, "--rows": GRID_ROWS } as React.CSSProperties}>
        {layout.map((p) => {
          const Widget = WIDGET_COMPONENTS[p.type];
          return (
            <div key={p.id} className="cell" style={{ gridColumn: `${p.x + 1} / span ${p.w}`, gridRow: `${p.y + 1} / span ${p.h}` }}>
              <Widget placement={p} profile={profile} />
              {editing && <EditControls placement={p} layout={layout} onChange={save} />}
            </div>
          );
        })}
        {!layout.length && !editing && (
          <div className="empty-home">
            <p className="muted">No widgets yet.</p>
            <button className="btn primary" onClick={() => setEditing(true)}>
              Add widgets
            </button>
          </div>
        )}
      </div>
      {editing ? (
        <EditBar profile={profile} layout={layout} onChange={save} onDone={() => setEditing(false)} />
      ) : (
        <button className="fab" onClick={() => setEditing(true)} aria-label="Edit layout">
          <Icon name="grid" size={18} />
        </button>
      )}
    </div>
  );
}

function EditBar({
  profile,
  layout,
  onChange,
  onDone,
}: {
  profile: Profile;
  layout: WidgetPlacement[];
  onChange: (l: WidgetPlacement[]) => void;
  onDone: () => void;
}) {
  const [message, setMessage] = useState("");
  const available = WIDGETS.filter((w) => !w.ownerOnly || profile.isOwner);
  function add(type: string) {
    const meta = widgetMeta(type)!;
    for (const size of [meta.defaultSize, meta.minSize]) {
      const spot = findSpot(layout, size.w, size.h);
      if (spot) {
        onChange([...layout, { id: newPlacementId(type), type, ...spot, ...size }]);
        setMessage("");
        return;
      }
    }
    setMessage("No room. Shrink or remove a widget first.");
  }
  return (
    <div className="edit-bar card">
      <strong>Edit layout</strong>
      <span className="muted small">Add:</span>
      {available.map((w) => (
        <button key={w.type} className="chip" onClick={() => add(w.type)}>
          <Icon name="plus" size={14} /> {w.name}
        </button>
      ))}
      {message && <span className="error small">{message}</span>}
      <span className="spacer" />
      <button className="btn primary" onClick={onDone}>
        Done
      </button>
    </div>
  );
}

function EditControls({
  placement,
  layout,
  onChange,
}: {
  placement: WidgetPlacement;
  layout: WidgetPlacement[];
  onChange: (l: WidgetPlacement[]) => void;
}) {
  const meta = widgetMeta(placement.type)!;
  function apply(delta: Partial<Record<"x" | "y" | "w" | "h", number>>) {
    const next = { ...placement };
    for (const k of ["x", "y", "w", "h"] as const) next[k] += delta[k] ?? 0;
    const fits =
      next.x >= 0 &&
      next.y >= 0 &&
      next.x + next.w <= GRID_COLS &&
      next.y + next.h <= GRID_ROWS &&
      next.w >= meta.minSize.w &&
      next.h >= meta.minSize.h &&
      !layout.some((o) => o.id !== placement.id && overlaps(o, next));
    if (fits) onChange(layout.map((o) => (o.id === placement.id ? next : o)));
  }
  return (
    <div className="edit-overlay">
      <div className="edit-title">{meta.name}</div>
      <div className="edit-pad">
        <span />
        <button onClick={() => apply({ y: -1 })} aria-label="Move up"><Icon name="up" /></button>
        <span />
        <button onClick={() => apply({ x: -1 })} aria-label="Move left"><Icon name="left" /></button>
        <button className="danger" onClick={() => onChange(layout.filter((o) => o.id !== placement.id))} aria-label="Remove">
          <Icon name="trash" />
        </button>
        <button onClick={() => apply({ x: 1 })} aria-label="Move right"><Icon name="right" /></button>
        <span />
        <button onClick={() => apply({ y: 1 })} aria-label="Move down"><Icon name="down" /></button>
        <span />
      </div>
      <div className="edit-size">
        <span className="small">Width</span>
        <button onClick={() => apply({ w: -1 })}>−</button>
        <b>{placement.w}</b>
        <button onClick={() => apply({ w: 1 })}>+</button>
        <span className="small">Height</span>
        <button onClick={() => apply({ h: -1 })}>−</button>
        <b>{placement.h}</b>
        <button onClick={() => apply({ h: 1 })}>+</button>
      </div>
    </div>
  );
}
