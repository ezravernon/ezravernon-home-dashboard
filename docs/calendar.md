# Calendar

## Data
- `calendars`: the shared **Household** calendar (`profile_id` null, kind `household`), one **personal** calendar per profile (created with the profile), and any **other** calendars (from the Google import or added in Settings). Other calendars can be shared or belong to one profile.
- **Holidays (BC)** is built in (`date-holidays` package), read-only and never stored.
- `events`: one row per event or recurring series. Times are wall-clock strings in Victoria time (`2026-12-21T09:30`, or `2026-12-21` for all-day with an exclusive end date).
  - `rrule`: iCalendar RRULE body, e.g. `FREQ=WEEKLY;BYDAY=MO,WE`. `UNTIL` is wall time too.
  - `exdates`: skipped occurrences.
  - Editing one occurrence creates a child row (`parent_id`, `original_start`) and adds the date to the parent's `exdates`.

## Editing repeating events
- **Only this event** → child row as above.
- **This and following** → the series gets an `UNTIL` just before this occurrence (or a smaller `COUNT`), and a new series starts here.
- **All events** → the series is changed; if the time moved, the whole series moves by the same amount.

Logic: `src/app/api/events/[id]/route.ts`, `src/lib/recurrence.ts`. Tests: `tests/recurrence.test.ts`.

## Which calendars a profile sees
Shared calendars plus its own. The **Everyone's** button on the Calendar page also shows other profiles' calendars (remembered per device).

## Google import
Settings → Import from Google takes the Google Takeout / Calendar export `.zip` (or `.ics` files) and contacts `.vcf` files (birthdays become yearly events). Parsing happens in the browser (`src/lib/ics.ts`), and events are sent in batches to `/api/import`. Re-importing skips events already imported (matched by UID). Google's own "Holidays in Canada" calendar is skipped by default because holidays are built in.

## Time zone
BC moved to permanent UTC-7 in 2026. The server (current time zone database) sends its rules to the iPad in the page (`window.__HD_TZ`), so an iPad with older time zone data still shows the right time.
