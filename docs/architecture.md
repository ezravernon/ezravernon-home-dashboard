# Architecture

## Stack
- **Next.js (App Router)** on **Vercel**. Pages are client components that poll small JSON API routes, which keeps the iPad light (A10 chip) and lets each widget refresh on its own schedule.
- **Postgres** via **Neon** (`DATABASE_URL`), accessed with **Drizzle ORM**. Locally, with no `DATABASE_URL`, an embedded **PGlite** database is used and migrated automatically.
- No UI framework: plain CSS with variables in `src/app/globals.css`.

## Folders
```
src/
  app/
    (app)/            signed-in pages (Home, Calendar, To-dos, Settings) inside the Shell
    api/              JSON route handlers, one folder per resource
    login/            the household login page
  components/         Shell (sidebar + header), AppContext, ProfilePicker, HomeGrid, Card, Icons …
  lib/
    db/schema.ts      every table
    db/index.ts       database client (Neon in production, PGlite locally)
    auth.ts           household password + signed session cookie
    time.ts           wall-clock time helpers (America/Vancouver)
    sun.ts            sunrise / sunset for light/dark mode
    client.ts         fetch helpers: api(), useApi() polling hook, useNow()
    weather.ts        Environment Canada forecast -> normalized days
    spotify.ts        Spotify OAuth tokens + Web API helper
    google/           Google Calendar: sign-in, format conversion, two-way sync
    coros.ts          COROS: OAuth (dynamic registration + PKCE) and a tiny MCP client
    coros-parse.ts    turns the COROS tools' text answers into numbers
  widgets/
    catalog.ts        widget metadata (name, sizes) – server-safe
    registry.tsx      widget type -> React component
    <name>/           one folder per widget
  proxy.ts            redirects to /login without a valid session cookie
drizzle/              SQL migrations (generated)
```

## Key ideas
- **One login, many profiles.** The session cookie proves the device belongs to the household. Which profile is active is remembered per device in `localStorage`, so switching is a tap.
- **Layouts** are stored on each profile as a list of `{type, x, y, w, h}` on a 12 × 6 grid (`profiles.layout`).
- **Times** are stored as wall-clock strings in Victoria time (see `src/lib/time.ts`). This keeps recurring events stable across daylight-saving changes.
- **Household settings** (theme mode, dimming, banner time) live in the `kv` table under `settings`. The `kv` table also holds integration tokens.
- **COROS** has no public REST API, but its official MCP server is open to any OAuth client. `src/lib/coros.ts` registers the dashboard, signs in once, then calls tools like `querySleepOverview` over JSON-RPC and parses their plain-text answers (`coros-parse.ts`, tests in `tests/coros.test.ts`). If a label changes, that one stat shows “–” instead of breaking.
- **Always-on display:** data hooks keep the last good data if a request fails, refresh when the app returns to the foreground, and the page reloads itself nightly at 03:30.

## Database changes
1. Edit `src/lib/db/schema.ts`.
2. `npx drizzle-kit generate --name what_changed`
3. Commit the new file in `drizzle/`. Vercel applies it during the build (`scripts/migrate.mjs`).
