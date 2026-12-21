"use client";

import { Card } from "@/components/Card";
import { useNow } from "@/lib/client";
import { sunTimes } from "@/lib/sun";
import { formatTime, longDate, toWall, todayWall } from "@/lib/time";
import type { WidgetProps } from "../types";

export default function ClockWidget({ profile }: WidgetProps) {
  const now = useNow("second");
  const use24h = !!profile.settings?.clock24h;
  const [time, ampm] = formatTime(toWall(now), use24h).split(" ");
  const seconds = String(now.getSeconds()).padStart(2, "0");
  const { sunrise, sunset } = sunTimes(now);
  return (
    <Card className="clock-widget">
      <div className="big-clock">
        <span className="time">{time}</span>
        <span className="sec">{seconds}</span>
        {ampm && <span className="ampm">{ampm}</span>}
      </div>
      <div className="muted">{longDate(todayWall(now))}</div>
      <div className="clock-sun small muted">
        ☀︎ {formatTime(toWall(sunrise), use24h)} · ☾ {formatTime(toWall(sunset), use24h)}
      </div>
    </Card>
  );
}
