"use client";

import { Card } from "@/components/Card";
import { weatherEmoji } from "@/lib/weather";
import { dayName } from "@/lib/time";
import { useWeather } from "./useWeather";

const deg = (n: number | null) => (n === null ? "–" : `${Math.round(n)}°`);

export default function WeatherWidget() {
  const { data, error } = useWeather();
  if (!data) return <Card title="Weather"><p className="muted small">{error ? "Weather is unavailable right now." : "Loading…"}</p></Card>;
  const [today, ...rest] = data.days;
  return (
    <section className="card widget weather">
      {data.alerts.map((a) => (
        <div key={a.title} className={`weather-alert ${a.type === "warning" ? "warn" : ""}`}>⚠︎ {a.title}</div>
      ))}
      <div className="weather-main">
        <div className="weather-now">
          <span className="weather-emoji" aria-hidden>{weatherEmoji(data.current.icon ?? today?.icon ?? null)}</span>
          <div>
            <div className="weather-temp">{deg(data.current.temp)}</div>
            <div className="weather-cond">{data.current.condition || today?.summary}</div>
            <div className="small muted">
              {today?.high != null && <>High {deg(today.high)} · </>}
              {today?.low != null && <>Low {deg(today.low)} · </>}
              {data.current.wind !== null && <>Wind {data.current.windDir} {data.current.wind} km/h</>}
            </div>
          </div>
          <div className="weather-place small muted">Victoria{data.stale ? " · offline" : ""}</div>
        </div>
        {today?.text && <p className="weather-text small muted">{today.text}</p>}
      </div>
      <div className="weather-days">
        {rest.map((d) => (
          <div key={d.date} className="weather-day" title={d.text}>
            <span className="small muted">{dayName(d.date, true)}</span>
            <span className="weather-day-emoji" aria-hidden>{weatherEmoji(d.icon)}</span>
            <span className="small">
              <b>{deg(d.high)}</b> <span className="muted">{deg(d.low)}</span>
            </span>
            {d.pop ? <span className="weather-pop">{d.pop}%</span> : null}
          </div>
        ))}
      </div>
    </section>
  );
}
