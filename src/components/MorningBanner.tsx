"use client";

import { useSyncExternalStore } from "react";
import { useApp } from "./AppContext";
import { Icon } from "./Icons";
import { useCalendars, useInstances } from "./calendar/useCalendar";
import { itemsOn } from "./calendar/layout";
import { useNow } from "@/lib/client";
import { addDays, formatTime, todayWall, toWall } from "@/lib/time";
import type { Profile } from "@/lib/db/schema";

/**
 * Extra lines for the morning banner (e.g. weather warnings). A feature adds
 * a hook here that returns its alerts for today.
 */
export type BannerAlert = { id: string; text: string; tone: "warn" | "info" };
const alertSources: Array<() => BannerAlert[]> = [];
export const registerBannerAlerts = (source: () => BannerAlert[]) => {
  if (!alertSources.includes(source)) alertSources.push(source);
};

const KEY = "hd.banner.dismissed";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

/** Shows from the banner time (6 AM by default) until noon, or until dismissed. */
export function MorningBanner() {
  const { profile, settings } = useApp();
  const now = useNow("minute");
  const today = todayWall(now);
  const hhmm = toWall(now).slice(11, 16);
  const dismissed = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => today);
  if (!profile || dismissed === today || hhmm < settings.bannerTime || hhmm >= "12:00") return null;
  return <BannerBody profile={profile} today={today} />;
}

function BannerBody({ profile, today }: { profile: Profile; today: string }) {
  const { visible } = useCalendars(profile);
  const { instances, loaded } = useInstances(today, addDays(today, 1), visible.map((c) => c.id));
  const alerts = alertSources.flatMap((s) => s());
  const use24h = !!profile.settings?.clock24h;
  const todays = itemsOn(today, instances);
  const special = todays.filter((i) => i.allDay);
  const timed = todays.filter((i) => !i.allDay);
  if (!loaded) return null;

  return (
    <div className="card banner">
      <div className="banner-icon"><Icon name="sun" size={26} /></div>
      <div className="grow">
        <strong>
          {timed.length === 0 ? "Nothing scheduled today" : `${timed.length} event${timed.length > 1 ? "s" : ""} today`}
          {timed[0] && <span className="muted"> · first at {formatTime(timed[0].start, use24h)}</span>}
        </strong>
        <div className="banner-items">
          {special.map((i) => (
            <span key={i.key} className="chip">{i.title}</span>
          ))}
          {timed.slice(0, 4).map((i) => (
            <span key={i.key} className="small">
              <b>{formatTime(i.start, use24h)}</b> {i.title}
            </span>
          ))}
          {timed.length > 4 && <span className="small muted">+{timed.length - 4} more</span>}
        </div>
        {alerts.map((a) => (
          <div key={a.id} className={`banner-alert ${a.tone}`}>{a.text}</div>
        ))}
      </div>
      <button
        className="icon-btn"
        aria-label="Dismiss"
        onClick={() => {
          localStorage.setItem(KEY, today);
          listeners.forEach((l) => l());
        }}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
