"use client";

import { useEffect } from "react";
import { api } from "@/lib/client";
import { CALENDAR_CHANGED } from "./calendar/useCalendar";

/** The always-on display keeps Google and the dashboard in step: one sync every two minutes. */
export function GoogleSync() {
  useEffect(() => {
    const run = async () => {
      const result = await api<{ changed: boolean }>("/api/google/sync", { method: "POST" }).catch(() => null);
      if (result?.changed) window.dispatchEvent(new Event(CALENDAR_CHANGED));
    };
    run();
    const timer = setInterval(run, 2 * 60_000);
    const onVisible = () => document.visibilityState === "visible" && run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
