import { describe, expect, it } from "vitest";
import type { WidgetPlacement } from "@/lib/db/schema";
import { arrange, makeRoom } from "@/widgets/arrange";
import { GRID_COLS, GRID_ROWS, defaultLayout, overlaps } from "@/widgets/catalog";

const p = (id: string, type: string, x: number, y: number, w: number, h: number): WidgetPlacement => ({ id, type, x, y, w, h });
const full = [
  p("cal", "calendar", 0, 0, 7, 6),
  p("wx", "weather", 7, 0, 5, 2),
  p("sp", "spotify", 7, 2, 5, 2),
  p("td", "todos", 7, 4, 5, 2),
];
const at = (l: WidgetPlacement[] | null, id: string) => l!.find((q) => q.id === id)!;

function expectValid(l: WidgetPlacement[] | null, count: number) {
  expect(l).not.toBeNull();
  expect(l).toHaveLength(count);
  for (const a of l!) {
    expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= GRID_COLS && a.y + a.h <= GRID_ROWS).toBe(true);
    for (const b of l!) if (a !== b) expect(overlaps(a, b)).toBe(false);
  }
}

describe("arrange", () => {
  it("trades places with a widget of the same size and leaves the rest alone", () => {
    const next = arrange(full, "wx", { x: 7, y: 4, w: 5, h: 2 });
    expectValid(next, 4);
    expect(at(next, "td")).toMatchObject({ x: 7, y: 0 });
    expect(at(next, "sp")).toEqual(full[2]);
    expect(at(next, "cal")).toEqual(full[0]);
  });

  it("moves a whole column when the big widget changes sides", () => {
    const next = arrange(full, "cal", { x: 5, y: 0, w: 7, h: 6 });
    expectValid(next, 4);
    expect(at(next, "cal").x).toBe(5);
    for (const id of ["wx", "sp", "td"]) expect(at(next, id).x).toBe(0);
  });

  it("swaps sizes when two different widgets can't otherwise fit", () => {
    const layout = [p("cal", "calendar", 0, 0, 8, 6), p("ag", "agenda", 8, 0, 4, 6)];
    const next = arrange(layout, "ag", { x: 2, y: 0, w: 4, h: 6 });
    expectValid(next, 2);
    expect(at(next, "ag")).toMatchObject({ x: 0, w: 8 });
    expect(at(next, "cal")).toMatchObject({ x: 8, w: 4 });
  });

  it("refuses a spot outside the grid or with no solution", () => {
    expect(arrange(full, "wx", { x: 9, y: 0, w: 5, h: 2 })).toBeNull();
    expect(arrange(full, "wx", { x: 7, y: 0, w: 5, h: 3 })).toBeNull();
  });

  it("keeps widget order so React elements aren't re-created", () => {
    expect(arrange(full, "td", { x: 7, y: 0, w: 5, h: 2 })!.map((q) => q.id)).toEqual(full.map((q) => q.id));
  });
});

describe("makeRoom", () => {
  it("uses a free spot at the default size", () => {
    const next = makeRoom(full.slice(0, 2), "spotify", "new");
    expectValid(next, 3);
    expect(at(next, "new")).toMatchObject({ w: 5, h: 2 });
  });

  it("shrinks the largest widget when the grid is full", () => {
    const next = makeRoom(full, "goals", "new");
    expectValid(next, 5);
    expect(at(next, "cal").h).toBe(5);
    expect(at(next, "wx")).toEqual(full[1]);
  });

  it("can always fit goals on the starting layout, and gives up when nothing can shrink", () => {
    expectValid(defaultLayout(), defaultLayout().length);
    const clocks = Array.from({ length: 36 }, (_, i) => p(`c${i}`, "clock", (i % 6) * 2, Math.floor(i / 6), 2, 1));
    expect(makeRoom(clocks, "goals", "new")).toBeNull();
  });
});
