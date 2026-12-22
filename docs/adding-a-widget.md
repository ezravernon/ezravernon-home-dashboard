# Adding a widget

A widget is a card on the Home grid. Each profile picks which widgets it shows and where.

1. **Metadata** – add an entry to `WIDGETS` in `src/widgets/catalog.ts`:
   ```ts
   { type: "quote", name: "Quote of the day", description: "…", defaultSize: { w: 4, h: 2 }, minSize: { w: 3, h: 1 }, href: "/quote" }
   ```
   Sizes are grid units (12 columns × 6 rows). `href` is the page that opens when the widget is tapped (start it with `<PageHead title="…" />`). Set `ownerOnly: true` to limit it to the owner profile.
2. **Component** – create `src/widgets/quote/QuoteWidget.tsx`:
   ```tsx
   "use client";
   import { Card } from "@/components/Card";
   import { useApi } from "@/lib/client";
   import type { WidgetProps } from "../types";

   export default function QuoteWidget({ profile }: WidgetProps) {
     const { data } = useApi<{ text: string }>("/api/quote", 60 * 60_000); // refresh hourly
     return <Card title="Quote">{data?.text ?? "…"}</Card>;
   }
   ```
3. **Register** it in `src/widgets/registry.tsx`: `quote: QuoteWidget`.
4. **Data** (if needed) – add `src/app/api/quote/route.ts`. Every `/api` route is already behind the household login.
5. It now appears on Home when you hold a widget and tap **Add widget**.

Tips
- Tapping a widget opens its page, except on buttons, links and fields. If your widget has other tappable parts, add their class to `INTERACTIVE` in `HomeGrid.tsx`.
- For a dropdown use `Select`, or `MorphPopover` for other menus, so it grows out of its button like the rest.
- Cards use `container-type: size`, so CSS can adapt to the widget's size with `cqw` / `cqh` units or `@container` queries.
- Use the colour variables (`var(--accent)`, `var(--muted)` …) so it works in light and dark mode.
- Keep refresh intervals sensible (minutes, not seconds) – the iPad is always on.
