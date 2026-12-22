"use client";

import { useApp } from "@/components/AppContext";
import { PageHead } from "@/components/PageHead";
import { formatTime, dayName, longDate, toWall } from "@/lib/time";
import { weatherEmoji } from "@/lib/weather";
import { degrees, useWeather } from "@/widgets/weather/useWeather";

export default function WeatherPage() {
  const { profile } = useApp();
  const { data, error } = useWeather();
  const use24h = !!profile?.settings?.clock24h;
  if (!data) return <div className="page"><PageHead title="Weather" /><p className="muted">{error ? "Weather is unavailable right now." : "Loading…"}</p></div>;
  const { current, days, hourly, alerts } = data;
  const [today, ...rest] = days;
  const facts = [
    today?.high != null && ["High", degrees(today.high)],
    today?.low != null && ["Low", degrees(today.low)],
    current.wind !== null && ["Wind", `${current.windDir ?? ""} ${current.wind} km/h`],
    current.gust !== null && ["Gusts", `${current.gust} km/h`],
    current.humidity !== null && ["Humidity", `${current.humidity}%`],
  ].filter((f): f is [string, string] => !!f);
  return (
    <div className="page">
      <PageHead title="Weather in Victoria">{data.stale && <span className="muted small">Offline, showing the last forecast</span>}</PageHead>
      {alerts.map((a) => (
        <div key={a.title} className={`weather-alert ${a.type === "warning" ? "warn" : ""}`}>⚠︎ {a.title}</div>
      ))}
      <section className="card settings-section">
        <div className="row wx-now">
          <span className="wx-emoji" aria-hidden>{weatherEmoji(current.icon ?? today?.icon ?? null)}</span>
          <div className="grow">
            <div className="wx-temp">{degrees(current.temp)}</div>
            <strong>{current.condition || today?.summary}</strong>
          </div>
          {facts.map(([label, value]) => (
            <div key={label} className="wx-fact"><span className="small muted">{label}</span><b>{value}</b></div>
          ))}
        </div>
        {today?.text && <p className="muted">{today.text}</p>}
      </section>
      {hourly.length > 0 && (
        <section className="card wx-hours scroll">
          {hourly.map((h) => (
            <div key={h.time} className="wx-hour">
              <span className="small muted">{formatTime(toWall(new Date(h.time)), use24h).replace(":00", "")}</span>
              <span className="wx-hour-emoji" aria-hidden>{weatherEmoji(h.icon)}</span>
              <b>{degrees(h.temp)}</b>
              <span className="weather-pop">{h.pop ? `${h.pop}%` : ""}</span>
            </div>
          ))}
        </section>
      )}
      <section className="card settings-section">
        {rest.map((d) => (
          <div key={d.date} className="list-row">
            <strong className="wx-day" title={longDate(d.date)}>{dayName(d.date, false)}</strong>
            <span className="wx-hour-emoji" aria-hidden>{weatherEmoji(d.icon)}</span>
            <span className="grow small muted">{d.text || d.summary}</span>
            <span><b>{degrees(d.high)}</b> <span className="muted">{degrees(d.low)}</span></span>
          </div>
        ))}
      </section>
    </div>
  );
}
