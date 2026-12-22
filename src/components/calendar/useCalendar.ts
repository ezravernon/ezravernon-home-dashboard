"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useApi } from "@/lib/client";
import type { CalendarInfo, Instance } from "@/lib/calendar-types";
import type { Profile } from "@/lib/db/schema";

const EVERYONE_KEY = "hd.calendar.everyone";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

/**
 * `available`: calendars the profile sees (shared ones, its own, and optionally everyone's).
 * `visible`: those not switched off with the quick toggles.
 */
export function useCalendars(profile: Profile | null) {
  const { data: calendars = [], reload } = useApi<CalendarInfo[]>("/api/calendars", 15 * 60_000);
  useReloadOnSync(reload);
  const everyone = useSyncExternalStore(subscribe, () => localStorage.getItem(EVERYONE_KEY) === "1", () => false);
  const setEveryone = useCallback((on: boolean) => {
    localStorage.setItem(EVERYONE_KEY, on ? "1" : "0");
    listeners.forEach((l) => l());
  }, []);
  const available = useMemo(
    () => calendars.filter((c) => everyone || c.profileId === null || c.profileId === profile?.id),
    [calendars, everyone, profile?.id],
  );
  const hiddenIds = profile?.settings?.hiddenCalendars;
  const visible = useMemo(() => available.filter((c) => !hiddenIds?.includes(c.id)), [available, hiddenIds]);
  const colors = useMemo(() => Object.fromEntries(calendars.map((c) => [c.id, c.color])), [calendars]);
  return { calendars, available, visible, colors, everyone, setEveryone, reload };
}

/** Sent when a Google sync brought in changes. */
export const CALENDAR_CHANGED = "hd:calendar-changed";

function useReloadOnSync(reload: () => void) {
  useEffect(() => {
    window.addEventListener(CALENDAR_CHANGED, reload);
    return () => window.removeEventListener(CALENDAR_CHANGED, reload);
  }, [reload]);
}

/** Only the occurrences on these calendars. Filtering here makes the quick toggles instant. */
export const onCalendars = (instances: Instance[], calendars: CalendarInfo[]) => {
  const ids = new Set(calendars.map((c) => c.id));
  return instances.filter((i) => ids.has(i.calendarId));
};

/** Occurrences in [from, to) for the given calendars, refreshed every few minutes. */
export function useInstances(from: string, to: string, calendarIds: string[]) {
  const ids = calendarIds.join(",");
  const url = calendarIds.length ? `/api/events?from=${from}&to=${to}&calendars=${ids}` : null;
  const { data, reload } = useApi<Instance[]>(url, 3 * 60_000);
  useReloadOnSync(reload);
  return { instances: data ?? [], reload, loaded: data !== undefined };
}
