/**
 * Environment Canada city forecast (api.weather.gc.ca, "citypageweather-realtime").
 * Victoria is site bc-85. Normalised into a small shape for the widget.
 */
import { addDays, todayWall } from "./time";

export const EC_SITE = "bc-85"; // Victoria
export const EC_URL = `https://api.weather.gc.ca/collections/citypageweather-realtime/items/${EC_SITE}?f=json`;

export type WeatherDay = {
  date: string;
  name: string;
  high: number | null;
  low: number | null;
  icon: number | null;
  summary: string;
  pop: number | null;
  nightIcon: number | null;
  nightSummary: string | null;
  text: string;
};

export type Weather = {
  updated: string;
  current: {
    temp: number | null;
    condition: string;
    icon: number | null;
    humidity: number | null;
    wind: number | null;
    gust: number | null;
    windDir: string | null;
  };
  days: WeatherDay[];
  hourly: Array<{ time: string; temp: number | null; icon: number | null; pop: number | null }>;
  alerts: Array<{ title: string; type: string; url: string | null; expires: string | null }>;
  sunrise: string | null;
  sunset: string | null;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
const en = (v: any) => (v && typeof v === "object" && "en" in v ? v.en : v);
const num = (v: any): number | null => {
  const n = Number(en(v));
  return v === undefined || v === null || en(v) === "" || Number.isNaN(n) ? null : n;
};

export function normalizeWeather(raw: any, now = new Date()): Weather {
  const p = raw?.properties ?? {};
  const cc = p.currentConditions ?? {};
  const today = todayWall(now);

  const days: WeatherDay[] = [];
  let date = today;
  const dayFor = (d: string, name: string) => {
    let day = days.find((x) => x.date === d);
    if (!day) {
      day = { date: d, name, high: null, low: null, icon: null, summary: "", pop: null, nightIcon: null, nightSummary: null, text: "" };
      days.push(day);
    }
    return day;
  };
  for (const f of p.forecastGroup?.forecasts ?? []) {
    const name: string = en(f.period?.textForecastName) ?? "";
    const night = /night/i.test(name);
    const temps: any[] = f.temperatures?.temperature ?? [];
    const temp = (cls: string) => num(temps.find((t) => en(t.class) === cls)?.value);
    const summary = en(f.abbreviatedForecast?.textSummary) ?? "";
    const text = en(f.textSummary) ?? "";
    const popMatch = /(\d+) percent chance/i.exec(text);
    const pop = num(f.abbreviatedForecast?.pop?.value) ?? (popMatch ? Number(popMatch[1]) : null);
    const day = dayFor(date, night ? (date === today ? "Today" : name.replace(/ night$/i, "")) : name);
    if (night) {
      day.low = temp("low") ?? day.low;
      day.nightIcon = num(f.abbreviatedForecast?.icon?.value);
      day.nightSummary = summary;
      if (!day.summary) {
        day.icon = day.nightIcon;
        day.summary = summary;
        day.text = text;
      }
      day.pop = Math.max(day.pop ?? 0, pop ?? 0) || day.pop;
      date = addDays(date, 1);
    } else {
      day.high = temp("high") ?? day.high;
      day.low = day.low ?? temp("low");
      day.icon = num(f.abbreviatedForecast?.icon?.value);
      day.summary = summary;
      day.text = text;
      day.pop = pop;
    }
  }

  const nowMs = now.getTime();
  const alerts = ((p.warnings ?? []) as any[])
    .filter((w) => !en(w.expiryTime) || Date.parse(en(w.expiryTime)) > nowMs)
    .map((w) => ({
      title: titleCase(en(w.description) ?? "Weather alert"),
      type: en(w.type) ?? "",
      url: en(w.url) ?? null,
      expires: en(w.expiryTime) ?? null,
    }))
    .filter((a, i, all) => all.findIndex((b) => b.title === a.title) === i);

  return {
    updated: en(p.lastUpdated) ?? p.lastUpdated ?? new Date().toISOString(),
    current: {
      temp: num(cc.temperature?.value),
      condition: en(cc.condition) ?? "",
      icon: num(cc.iconCode?.value),
      humidity: num(cc.relativeHumidity?.value),
      wind: num(cc.wind?.speed?.value),
      gust: num(cc.wind?.gust?.value),
      windDir: en(cc.wind?.direction?.value) ?? null,
    },
    days: days.slice(0, 7),
    hourly: ((p.hourlyForecastGroup?.hourlyForecasts ?? []) as any[])
      .filter((h) => Date.parse(h.timestamp) >= nowMs - 3600_000)
      .slice(0, 12)
      .map((h) => ({ time: h.timestamp, temp: num(h.temperature?.value), icon: num(h.iconCode?.value), pop: num(h.lop?.value) })),
    alerts,
    sunrise: en(p.riseSet?.sunrise) ?? null,
    sunset: en(p.riseSet?.sunset) ?? null,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Environment Canada icon code -> emoji (no icon downloads needed). */
export function weatherEmoji(code: number | null): string {
  if (code === null) return "·";
  const map: Record<number, string> = {
    0: "☀️", 1: "🌤️", 2: "⛅", 3: "🌥️", 4: "🌥️", 5: "🌤️", 6: "🌦️", 7: "🌨️", 8: "🌨️", 9: "⛈️",
    10: "☁️", 11: "🌧️", 12: "🌧️", 13: "🌧️", 14: "🧊", 15: "🌨️", 16: "❄️", 17: "❄️", 18: "❄️", 19: "⛈️",
    20: "🌫️", 21: "🌫️", 22: "🌥️", 23: "🌫️", 24: "🌫️", 25: "🌬️", 26: "❄️", 27: "🧊", 28: "🌦️",
    30: "🌙", 31: "🌙", 32: "☁️", 33: "☁️", 34: "☁️", 35: "🌙", 36: "🌧️", 37: "🌨️", 38: "🌨️", 39: "⛈️",
    40: "🌬️", 41: "🌪️", 42: "🌪️", 43: "💨", 44: "🌫️", 45: "🌪️", 46: "⛈️", 47: "⛈️", 48: "🌪️",
  };
  return map[code] ?? "🌡️";
}
