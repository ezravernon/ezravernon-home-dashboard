"use client";

import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "./AppContext";
import { Icon } from "./Icons";
import { MorningBanner } from "./MorningBanner";
import { MorphPopover } from "./MorphPopover";
import { useGridDrag } from "./useGridDrag";
import type { Profile, WidgetPlacement } from "@/lib/db/schema";
import { setMorphOrigin } from "@/lib/morph";
import { makeRoom } from "@/widgets/arrange";
import { WIDGETS, newPlacementId, widgetMeta } from "@/widgets/catalog";
import { WIDGET_COMPONENTS } from "@/widgets/registry";

/** Tapping these does their own thing instead of opening the widget's page. */
const INTERACTIVE = "button, a, input, textarea, select, label, .todo, .goal, .tg, .month";
/** Holding these selects text or moves a slider, so it doesn't start edit mode. */
const NO_HOLD = "input, textarea, select";
/** Edit mode ends by itself, so the wall display is never left wiggling. */
const EDIT_IDLE_MS = 90_000;

export function HomeGrid() {
  const { profile } = useApp();
  return profile ? <Grid key={profile.id} profile={profile} /> : null;
}

/** Widgets only re-render for their own reasons, not for every step of a drag. */
const Widget = memo(function Widget({ placement, profile }: { placement: WidgetPlacement; profile: Profile }) {
  const Component = WIDGET_COMPONENTS[placement.type];
  return <Component placement={placement} profile={profile} />;
});

/**
 * The profile's home screen: widgets on a 12 x 6 grid. Tap a widget to open
 * its page; hold one to move, resize, add or remove widgets.
 */
function Grid({ profile }: { profile: Profile }) {
  const { updateProfile } = useApp();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const layout = useMemo(() => profile.layout.filter((p) => WIDGET_COMPONENTS[p.type] && widgetMeta(p.type)), [profile.layout]);
  const save = useCallback(
    (next: WidgetPlacement[]) => {
      updateProfile(profile.id, { layout: next });
    },
    [updateProfile, profile.id],
  );
  const startEditing = useCallback(() => setEditing(true), []);
  const { gridRef, ready, shown, active, toPx, press, takeSwallowedClick } = useGridDrag({ layout, editing, onHold: startEditing, onChange: save });

  useEffect(() => {
    if (!editing || active) return;
    const timer = setTimeout(() => setEditing(false), EDIT_IDLE_MS);
    return () => clearTimeout(timer);
  }, [editing, active, layout]);

  function open(e: React.MouseEvent<HTMLElement>, type: string) {
    const target = e.target as Element;
    // Dialogs opened by a widget live outside the cell but still bubble here in React.
    if (editing || !e.currentTarget.contains(target) || target.closest(INTERACTIVE)) return;
    setMorphOrigin(e.currentTarget);
    router.push(widgetMeta(type)!.href);
  }

  const landing = active && shown.find((p) => p.id === active.id);

  return (
    <div className="home">
      <MorningBanner />
      <div
        ref={gridRef}
        className={`grid ${editing ? "editing" : ""}`}
        onClick={(e) => e.target === e.currentTarget && setEditing(false)}
      >
        {landing && <div className="cell landing" style={place(toPx(landing))} />}
        {ready &&
          shown.map((p, i) => {
            const held = active?.id === p.id ? active : null;
            return (
              <div
                key={p.id}
                className={`cell ${held ? `held ${held.kind}` : ""}`}
                style={place(held ? held.rect : toPx(p))}
                onPointerDown={(e) => {
                  const target = e.target as Element;
                  if (e.currentTarget.contains(target) && !target.closest(NO_HOLD)) press(e, p.id);
                }}
                onClickCapture={(e) => {
                  if (!takeSwallowedClick()) return;
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onClick={(e) => open(e, p.type)}
                onContextMenu={(e) => e.preventDefault()}
              >
                <div className="cell-inner" style={{ animationDelay: `${-(i % 4) * 90}ms` }}>
                  <Widget placement={p} profile={profile} />
                  {editing && (
                    <div className="edit-cover">
                      <button
                        className="edit-remove"
                        aria-label={`Remove ${widgetMeta(p.type)!.name}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => save(layout.filter((o) => o.id !== p.id))}
                      >
                        <Icon name="minus" size={18} />
                      </button>
                      <span
                        className="edit-resize"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          press(e, p.id, "resize");
                        }}
                      >
                        <Icon name="resize" size={22} />
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        {!layout.length && !editing && (
          <div className="empty-home">
            <p className="muted">No widgets yet.</p>
            <button className="btn primary" onClick={startEditing}>Add widgets</button>
          </div>
        )}
      </div>
      {editing && createPortal(<EditBar profile={profile} layout={layout} onChange={save} onDone={() => setEditing(false)} />, document.body)}
    </div>
  );
}

const place = (r: { left: number; top: number; width: number; height: number }): React.CSSProperties => ({
  transform: `translate3d(${r.left}px, ${r.top}px, 0)`,
  width: r.width,
  height: r.height,
});

/** Floats over the header, so the grid doesn't change size under the finger when edit mode starts. */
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
  const [full, setFull] = useState(false);
  const available = WIDGETS.filter((w) => !w.ownerOnly || profile.isOwner);
  return (
    <div className="edit-bar">
      <MorphPopover className="btn" ariaLabel="Add widget" trigger={<><Icon name="plus" size={16} /> Add widget</>}>
        {(close) => (
          <>
            {available.map((w) => (
              <button
                key={w.type}
                type="button"
                role="menuitem"
                className="morph-item"
                onClick={() => {
                  const next = makeRoom(layout, w.type, newPlacementId(w.type));
                  setFull(!next);
                  if (!next) return;
                  onChange(next);
                  close();
                }}
              >
                <span className="grow">
                  <strong>{w.name}</strong>
                  <span className="small muted">{w.description}</span>
                </span>
                {layout.some((p) => p.type === w.type) ? <span className="small muted">Added</span> : <Icon name="plus" size={16} />}
              </button>
            ))}
            {full && <p className="error small morph-note">No room left. Remove a widget first.</p>}
          </>
        )}
      </MorphPopover>
      <button className="btn primary" onClick={onDone}>Done</button>
    </div>
  );
}
