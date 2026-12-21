# Home dashboard

A wall-mounted household dashboard for an iPad (6th gen, landscape), replacing Google Calendar.
Built with Next.js, hosted on Vercel, data in Postgres (Neon).

- **Calendar** – day / week / month, shared household calendar + one per profile, recurring events, one-time Google import
- **Weather** – Environment Canada, Victoria BC, 7-day
- **Spotify** – now playing, play / pause / skip
- **To-dos** – household list + one per profile
- **Fitness** – COROS sleep, HRV, resting HR, recovery, training load, steps, recent and planned workouts (owner's profile only)
- Profiles with their own widget layout, light/dark by sunrise/sunset, night dimming, 6 AM morning banner

## Run locally

```bash
npm install
npm run dev          # http://localhost:3000, password "dev", data in ./.data
```

No database setup is needed locally: without `DATABASE_URL` the app uses an embedded PGlite database.

## Docs

- [Architecture](docs/architecture.md) – how the pieces fit together
- [Adding a widget](docs/adding-a-widget.md)
- [Calendar](docs/calendar.md) – data model, repeating events, Google import
- Weather: `src/lib/weather.ts` (Environment Canada site `bc-85`, cached 10 min, last good forecast kept in the database)
- [Setup: Vercel, Spotify, domain and iPad](docs/setup.md)
