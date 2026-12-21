"use client";

import { useEffect, useState } from "react";
import { useApp } from "./AppContext";
import { useNow } from "@/lib/client";
import { inWindow, isDaytime } from "@/lib/sun";
import { toWall } from "@/lib/time";

/**
 * Light at sunrise, dark at sunset (or a fixed mode from Settings), and a
 * heavy dimming layer overnight. Tapping the dimmed screen wakes it for 2 minutes.
 * Note: a web page can't change the iPad's backlight, so dimming is an overlay.
 */
export function ThemeController() {
  const { settings } = useApp();
  const now = useNow("minute");
  const [wokenUntil, setWokenUntil] = useState(0);

  const theme = settings.themeMode === "auto" ? (isDaytime(now) ? "light" : "dark") : settings.themeMode;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0f1012" : "#eceef1");
  }, [theme]);

  const hhmm = toWall(now).slice(11, 16);
  const dim = settings.dimLevel > 0 && inWindow(hhmm, settings.dimStart, settings.dimEnd) && now.getTime() > wokenUntil;
  if (!dim) return null;
  return (
    <div
      className="dimmer"
      style={{ opacity: settings.dimLevel }}
      onPointerDown={(e) => {
        e.preventDefault();
        setWokenUntil(Date.now() + 2 * 60_000);
      }}
    />
  );
}
