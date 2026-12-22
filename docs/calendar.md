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

## Out of office and auto-decline
Google keeps its own focus time, out-of-office and working hours for work and school accounts, so the dashboard has its own versions. In Google they appear as ordinary busy events.
- A `focus` or `ooo` (out-of-office) event with `auto_decline` set declines overlapping Google invitations that haven't been answered, up to 180 days ahead. It must be on a calendar that syncs with Google. It's on by default for out-of-office and off for focus time.
- For a repeating invitation, only the overlapping occurrences are declined. All-day invitations don't count against focus time.
- The organiser is told, with a short note. Declined invitations stay on the calendar, crossed out.

## Google sync
Two-way, in `src/lib/google/`: `client.ts` (sign-in and API calls), `convert.ts` (formats) and `sync.ts`. Tests: `tests/google-sync.test.ts`, against `tests/helpers/fake-google.ts`.
- **When:** every two minutes while a dashboard is open (`GoogleSync.tsx`), and right after each edit. Nothing runs when no dashboard is open.
- **One round:** read Google's changes (with a sync token per calendar), decline overlapping invitations, send the dashboard's changes. A lock in `kv` allows one round at a time.
- **Merging:** `events.google_base` is the version both sides last agreed on. Edits on both sides merge field by field; if the same field changed on both, the dashboard's wins. An event deleted in Google is deleted here.
- **Sending:** `google_dirty` counts unsent edits, and `google_deletions` lists unsent deletions. Only changed fields are sent, so guests, reminders and video links stay as they are. Guests are notified of changes, as in Google Calendar. Outages are retried; refusals are listed in Settings.
- **First sync:** events from the .ics import are matched by UID, whichever calendar they're in, and move to the paired calendar. Events made here are added to Google. Imported events that Google no longer has stay here and aren't put back.
- **Not covered:** a series set in another time zone keeps its first date's Victoria time, so it can be an hour off after the other place changes its clocks. Extra dates (RDATE) are ignored.

## Google import
Settings → Import a calendar file takes the Google Takeout / Calendar export `.zip` (or `.ics` files) and contacts `.vcf` files (birthdays become yearly events). Parsing happens in the browser (`src/lib/ics.ts`), and events are sent in batches to `/api/import`. Re-importing skips events already imported (matched by UID). Google's own "Holidays in Canada" calendar is skipped by default because holidays are built in.

## Time zone
BC moved to permanent UTC-7 in 2026. The server (current time zone database) sends its rules to the iPad in the page (`window.__HD_TZ`), so an iPad with older time zone data still shows the right time.
