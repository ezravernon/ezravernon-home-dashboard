"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WidgetPlacement } from "@/lib/db/schema";
import { arrange } from "@/widgets/arrange";
import { GRID_COLS, GRID_ROWS, widgetMeta } from "@/widgets/catalog";

const GAP = 12; // matches --gap
const HOLD_MS = 450;
/** Finger movement that means "scrolling" before the hold, or "dragging" in edit mode. */
const SLOP = 8;

type Px = { left: number; top: number; width: number; height: number };
type Kind = "move" | "resize";
type Session = {
  id: string;
  kind: Kind;
  pointerId: number;
  startX: number;
  startY: number;
  /** Where the widget was when the drag began; null until it really begins. */
  from: Px | null;
  /** Always rearranged from the layout at the start, so passing over widgets doesn't shuffle them for good. */
  base: WidgetPlacement[];
  latest: WidgetPlacement[];
  lastCell: string;
  hold?: ReturnType<typeof setTimeout>;
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Hold-and-drag for the home grid, like the iPad's Home Screen: hold a widget
 * to enter edit mode and pick it up, drag it, and the others make way.
 */
export function useGridDrag({
  layout,
  editing,
  onHold,
  onChange,
}: {
  layout: WidgetPlacement[];
  editing: boolean;
  onHold: () => void;
  onChange: (next: WidgetPlacement[]) => void;
}) {
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [preview, setPreview] = useState<WidgetPlacement[] | null>(null);
  const [active, setActive] = useState<{ id: string; kind: Kind; rect: Px } | null>(null);
  const session = useRef<Session | null>(null);
  /** The tap that ends a hold must not also press what's under the finger. */
  const swallowClick = useRef(false);

  useEffect(() => {
    if (!grid) return;
    const observer = new ResizeObserver(() => setSize({ w: grid.clientWidth, h: grid.clientHeight }));
    observer.observe(grid);
    // Once a widget is picked up the finger moves it, instead of scrolling the list inside it.
    const stopScroll = (e: TouchEvent) => session.current?.from && e.preventDefault();
    grid.addEventListener("touchmove", stopScroll, { passive: false });
    return () => {
      observer.disconnect();
      grid.removeEventListener("touchmove", stopScroll);
    };
  }, [grid]);

  const colStep = size ? (size.w + GAP) / GRID_COLS : 0;
  const rowStep = size ? (size.h + GAP) / GRID_ROWS : 0;
  const toPx = useCallback(
    (p: { x: number; y: number; w: number; h: number }): Px => ({
      left: p.x * colStep,
      top: p.y * rowStep,
      width: p.w * colStep - GAP,
      height: p.h * rowStep - GAP,
    }),
    [colStep, rowStep],
  );

  const begin = useCallback(
    (s: Session) => {
      const item = s.base.find((p) => p.id === s.id);
      if (!item) return;
      s.from = toPx(item);
      setActive({ id: s.id, kind: s.kind, rect: s.from });
    },
    [toPx],
  );

  const track = useCallback(
    (s: Session, dx: number, dy: number) => {
      const from = s.from!;
      const item = s.base.find((p) => p.id === s.id)!;
      const min = widgetMeta(item.type)!.minSize;
      const smallest = toPx({ x: 0, y: 0, ...min });
      const rect =
        s.kind === "move"
          ? { ...from, left: from.left + dx, top: from.top + dy }
          : {
              ...from,
              width: clamp(from.width + dx, smallest.width, size!.w - from.left),
              height: clamp(from.height + dy, smallest.height, size!.h - from.top),
            };
      setActive({ id: s.id, kind: s.kind, rect });
      const target =
        s.kind === "move"
          ? {
              x: clamp(Math.round(rect.left / colStep), 0, GRID_COLS - item.w),
              y: clamp(Math.round(rect.top / rowStep), 0, GRID_ROWS - item.h),
              w: item.w,
              h: item.h,
            }
          : { x: item.x, y: item.y, w: Math.round((rect.width + GAP) / colStep), h: Math.round((rect.height + GAP) / rowStep) };
      const cell = Object.values(target).join();
      if (cell === s.lastCell) return;
      s.lastCell = cell;
      const next = arrange(s.base, s.id, target);
      // No room there: keep showing the last arrangement that worked.
      if (!next) return;
      s.latest = next;
      setPreview(next);
    },
    [colStep, rowStep, size, toPx],
  );

  const end = useCallback(
    (drop: boolean) => {
      const s = session.current;
      session.current = null;
      if (!s) return;
      clearTimeout(s.hold);
      if (!s.from) return;
      if (drop && s.latest !== s.base) onChange(s.latest);
      setActive(null);
      setPreview(null);
    },
    [onChange],
  );

  // Listen on the window: the finger can leave the widget, or the widget can re-render under it.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = session.current;
      if (!s || e.pointerId !== s.pointerId) return;
      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      if (!s.from) {
        if (Math.hypot(dx, dy) < SLOP) return;
        if (s.hold !== undefined) return end(false); // moved before the hold: a scroll, not a drag
        begin(s);
      }
      if (s.from) track(s, dx, dy);
    };
    const up = (e: PointerEvent) => e.pointerId === session.current?.pointerId && end(true);
    const cancel = (e: PointerEvent) => e.pointerId === session.current?.pointerId && end(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [begin, track, end]);

  useEffect(() => () => clearTimeout(session.current?.hold), []);

  /** Call from pointerdown on a widget (or its resize handle). */
  function press(e: React.PointerEvent, id: string, kind: Kind = "move") {
    swallowClick.current = false;
    if (session.current || e.button !== 0) return;
    const s: Session = {
      id,
      kind,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      from: null,
      base: layout,
      latest: layout,
      lastCell: "",
    };
    session.current = s;
    if (editing) return;
    s.hold = setTimeout(() => {
      swallowClick.current = true;
      onHold();
      begin(s);
    }, HOLD_MS);
  }

  /** True once after a hold, for the click that follows it. */
  function takeSwallowedClick() {
    const was = swallowClick.current;
    swallowClick.current = false;
    return was;
  }

  return { gridRef: setGrid, ready: !!size, shown: preview ?? layout, active, toPx, press, takeSwallowedClick };
}
