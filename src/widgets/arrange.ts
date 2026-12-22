/**
 * Moving widgets around the home grid. Pure functions, tested in
 * tests/arrange.test.ts. HomeGrid calls `arrange` while a widget is dragged or
 * resized, and `makeRoom` when one is added.
 */
import type { WidgetPlacement } from "@/lib/db/schema";
import { GRID_COLS, GRID_ROWS, findSpot, overlaps, widgetMeta } from "./catalog";

type Rect = { x: number; y: number; w: number; h: number };

const inGrid = (r: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.w <= GRID_COLS && r.y + r.h <= GRID_ROWS;
const distance = (a: Rect, b: Rect) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Search limit: keeps a drag step quick on the iPad even when nothing fits. */
const MAX_STEPS = 4000;

/**
 * Put widget `id` at `target` and move the others out of the way, keeping each
 * as close as possible to where it was. Returns null if they can't all fit.
 */
export function arrange(layout: WidgetPlacement[], id: string, target: Rect): WidgetPlacement[] | null {
  const moving = layout.find((p) => p.id === id);
  if (!moving || !inGrid(target)) return null;
  const placed = { ...moving, ...target };
  const others = layout.filter((p) => p.id !== id);
  const untouched = others.filter((p) => !overlaps(p, placed));
  const displaced = others.filter((p) => overlaps(p, placed));
  // First try to leave everything the widget doesn't cover exactly where it is.
  const packed = pack([placed, ...untouched], displaced) ?? pack([placed], others) ?? swap(others, moving, placed);
  return packed && layout.map((p) => packed.find((q) => q.id === p.id)!);
}

/** Fit `items` around `fixed` by backtracking, trying the nearest free spots first. */
function pack(fixed: WidgetPlacement[], items: WidgetPlacement[]): WidgetPlacement[] | null {
  // Big widgets have the fewest possible spots, so place them first.
  const queue = [...items].sort((a, b) => b.w * b.h - a.w * a.h);
  let steps = 0;
  function place(i: number, done: WidgetPlacement[]): WidgetPlacement[] | null {
    if (i === queue.length) return done;
    const item = queue[i];
    const spots: WidgetPlacement[] = [];
    for (let y = 0; y + item.h <= GRID_ROWS; y++)
      for (let x = 0; x + item.w <= GRID_COLS; x++) {
        const spot = { ...item, x, y };
        if (!done.some((d) => overlaps(d, spot))) spots.push(spot);
      }
    spots.sort((a, b) => distance(a, item) - distance(b, item));
    for (const spot of spots) {
      if (++steps > MAX_STEPS) return null;
      const result = place(i + 1, [...done, spot]);
      if (result) return result;
    }
    return null;
  }
  return place(0, fixed);
}

/** Last resort: trade places (and sizes) with the widget under the middle of the dragged one. */
function swap(others: WidgetPlacement[], moving: WidgetPlacement, target: Rect): WidgetPlacement[] | null {
  const cx = target.x + target.w / 2;
  const cy = target.y + target.h / 2;
  const other = others.find((p) => cx >= p.x && cx < p.x + p.w && cy >= p.y && cy < p.y + p.h);
  if (!other || !allowsSize(moving, other) || !allowsSize(other, moving)) return null;
  const a = { ...moving, x: other.x, y: other.y, w: other.w, h: other.h };
  const b = { ...other, x: moving.x, y: moving.y, w: moving.w, h: moving.h };
  return [a, b, ...others.filter((p) => p !== other)];
}

function allowsSize(p: WidgetPlacement, size: { w: number; h: number }) {
  const min = widgetMeta(p.type)?.minSize ?? { w: 1, h: 1 };
  return size.w >= min.w && size.h >= min.h;
}

/**
 * Add a widget. If there's no free space, the others are packed together, and
 * then the largest ones shrink a row or column at a time (never below their minimum).
 */
export function makeRoom(layout: WidgetPlacement[], type: string, id: string): WidgetPlacement[] | null {
  const meta = widgetMeta(type);
  if (!meta) return null;
  for (const size of [meta.defaultSize, meta.minSize]) {
    const spot = findSpot(layout, size.w, size.h);
    if (spot) return growInto([...layout, { id, type, ...spot, ...size }], id, meta.defaultSize);
  }
  let current = layout;
  for (;;) {
    const added = { id, type, x: 0, y: GRID_ROWS - meta.minSize.h, ...meta.minSize };
    const spot = findSpot(current, added.w, added.h);
    const next = spot ? [...current, { ...added, ...spot }] : pack([], [...current, added]);
    if (next) return growInto(next, id, meta.defaultSize);
    const smaller = shrinkLargest(current);
    if (!smaller) return null;
    current = smaller;
  }
}

function shrinkLargest(layout: WidgetPlacement[]): WidgetPlacement[] | null {
  for (const p of [...layout].sort((a, b) => b.w * b.h - a.w * a.h)) {
    const next = allowsSize(p, { w: p.w, h: p.h - 1 }) ? { ...p, h: p.h - 1 } : allowsSize(p, { w: p.w - 1, h: p.h }) ? { ...p, w: p.w - 1 } : null;
    if (next) return layout.map((o) => (o === p ? next : o));
  }
  return null;
}

/** Let a widget added at its minimum size use the free cells beside and below it. */
function growInto(layout: WidgetPlacement[], id: string, upTo: { w: number; h: number }) {
  let item = layout.find((p) => p.id === id)!;
  const others = layout.filter((p) => p.id !== id);
  const fits = (r: WidgetPlacement) => inGrid(r) && !others.some((o) => overlaps(o, r));
  while (item.w < upTo.w && fits({ ...item, w: item.w + 1 })) item = { ...item, w: item.w + 1 };
  while (item.h < upTo.h && fits({ ...item, h: item.h + 1 })) item = { ...item, h: item.h + 1 };
  return [...others, item];
}
