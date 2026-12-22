/**
 * Widget catalog: metadata only, safe to import on the server and the client.
 * The React components live in src/widgets/registry.tsx.
 * See docs/adding-a-widget.md.
 */
import type { WidgetPlacement } from "@/lib/db/schema";

export type WidgetMeta = {
  type: string;
  name: string;
  description: string;
  /** Grid units: 12 columns x 6 rows. */
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
  /** The full page that opens when the widget is tapped. */
  href: string;
  /** Only the owner profile can add it (fitness). */
  ownerOnly?: boolean;
};

export const GRID_COLS = 12;
export const GRID_ROWS = 6;

export const WIDGETS: WidgetMeta[] = [
  { type: "calendar", name: "Calendar", description: "Day, week and month views", defaultSize: { w: 7, h: 6 }, minSize: { w: 4, h: 3 }, href: "/calendar" },
  { type: "agenda", name: "Up next", description: "Today's and tomorrow's events as a list", defaultSize: { w: 4, h: 3 }, minSize: { w: 3, h: 2 }, href: "/calendar" },
  { type: "weather", name: "Weather", description: "Victoria forecast from Environment Canada", defaultSize: { w: 5, h: 2 }, minSize: { w: 3, h: 2 }, href: "/weather" },
  { type: "spotify", name: "Spotify", description: "Now playing, with play, pause and skip", defaultSize: { w: 5, h: 2 }, minSize: { w: 3, h: 2 }, href: "/spotify" },
  { type: "todos", name: "To-dos", description: "Your list and the household list", defaultSize: { w: 5, h: 2 }, minSize: { w: 3, h: 2 }, href: "/todos" },
  { type: "goals", name: "Goals", description: "Your top three goals", defaultSize: { w: 5, h: 2 }, minSize: { w: 3, h: 1 }, href: "/goals" },
  { type: "fitness", name: "Fitness", description: "COROS sleep, HRV, recovery, load and workouts", defaultSize: { w: 5, h: 4 }, minSize: { w: 3, h: 2 }, ownerOnly: true, href: "/fitness" },
  { type: "clock", name: "Clock", description: "Large clock and date", defaultSize: { w: 4, h: 2 }, minSize: { w: 2, h: 1 }, href: "/clock" },
];

export const widgetMeta = (type: string) => WIDGETS.find((w) => w.type === type);

/** Layout a new profile starts with. */
export function defaultLayout(): WidgetPlacement[] {
  const want: Array<[string, number, number, number, number]> = [
    ["calendar", 0, 0, 7, 5],
    ["weather", 7, 0, 5, 2],
    ["spotify", 7, 2, 5, 2],
    ["todos", 7, 4, 5, 2],
    ["goals", 0, 5, 7, 1],
  ];
  const out: WidgetPlacement[] = [];
  for (const [type, x, y, w, h] of want) {
    if (!widgetMeta(type)) continue;
    const p = { id: newPlacementId(type), type, x, y, w, h };
    if (out.some((o) => overlaps(o, p))) continue;
    out.push(p);
  }
  return out;
}

export function overlaps(a: Omit<WidgetPlacement, "id" | "type">, b: Omit<WidgetPlacement, "id" | "type">) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** First free spot for a widget of the given size, or null if the grid is full. */
export function findSpot(layout: WidgetPlacement[], w: number, h: number) {
  for (let y = 0; y + h <= GRID_ROWS; y++)
    for (let x = 0; x + w <= GRID_COLS; x++)
      if (!layout.some((p) => overlaps(p, { x, y, w, h }))) return { x, y };
  return null;
}

export const newPlacementId = (type: string) => `${type}-${Math.random().toString(36).slice(2, 8)}`;
