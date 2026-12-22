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

The **quick toggles** under the calendar (the layers button on the Home widget) hide or show single calendars. They are saved per profile in `profiles.settings.hiddenCalendars`. The morning banner still counts hidden calendars, so nothing is missed by accident.

Every calendar can have any hex colour (Settings → Calendars). A personal calendar follows its profile's colour until it is given its own.

## Focus time and working hours
- An event has a `type`: `event` or `focus`. Focus time is always timed, is drawn striped, and the editor points out when something overlaps it.
- **Working hours** are per profile (`profiles.settings.workingHours`): seven lists of ranges, Sunday first, so a day can be split. The calendar shades the time outside them. Logic: `src/lib/working-hours.ts`.

## Google import
Settings → Import from Google takes the Google Takeout / Calendar export `.zip` (or `.ics` files) and contacts `.vcf` files (birthdays become yearly events). Parsing happens in the browser (`src/lib/ics.ts`), and events are sent in batches to `/api/import`. Re-importing skips events already imported (matched by UID). Google's own "Holidays in Canada" calendar is skipped by default because holidays are built in.

## Time zone
BC moved to permanent UTC-7 in 2026. The server (current time zone database) sends its rules to the iPad in the page (`window.__HD_TZ`), so an iPad with older time zone data still shows the right time.
