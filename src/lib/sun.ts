import * as SunCalc from "suncalc";
import { LOCATION, todayWall, wallToInstant } from "./time";

/** Sunrise and sunset in Victoria for the local day containing `now`. */
export function sunTimes(now = new Date()) {
  const noon = wallToInstant(`${todayWall(now)}T12:00`);
  const t = SunCalc.getTimes(noon, LOCATION.lat, LOCATION.lon);
  // Fallbacks only matter at polar latitudes, never in Victoria.
  return {
    sunrise: t.sunrise && !isNaN(+t.sunrise) ? t.sunrise : wallToInstant(`${todayWall(now)}T07:00`),
    sunset: t.sunset && !isNaN(+t.sunset) ? t.sunset : wallToInstant(`${todayWall(now)}T18:00`),
  };
}

export function isDaytime(now = new Date()) {
  const { sunrise, sunset } = sunTimes(now);
  return now >= sunrise && now < sunset;
}

/** Is local "HH:mm" inside [start, end), wrapping past midnight. */
export function inWindow(hhmm: string, start: string, end: string) {
  if (start === end) return false;
  return start < end ? hhmm >= start && hhmm < end : hhmm >= start || hhmm < end;
}
