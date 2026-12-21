/**
 * Parsers for the COROS MCP tools' plain-text answers. COROS returns
 * human-readable text, not JSON, so each parser pulls out the numbers it
 * knows and ignores the rest. If COROS changes a label, that stat goes
 * missing from the widget instead of breaking it.
 * Example inputs are in tests/fixtures/coros/.
 */

export type FitnessSummary = {
  connected: boolean;
  error?: string;
  updatedAt?: number;
  restingHr?: number;
  hrvBaseline?: number;
  day?: { date: string; steps: number; calories: number; exerciseMin: number; stress?: number };
  sleep?: {
    date: string;
    score?: number;
    asleep?: string;
    deep?: number;
    light?: number;
    rem?: number;
    awake?: number;
    window?: string;
  };
  hrv?: { date: string; avg: number; label?: string; low?: number; high?: number; baseline?: number };
  recovery?: { percent: number; level?: string; fullIn?: string };
  load?: { date: string; comment?: string; shortTerm?: number; longTerm?: number; ratio?: number };
  workouts: Workout[];
  planned: string[];
};

export type Workout = {
  name: string;
  date: string;
  duration?: string;
  distanceKm?: number;
  pace?: string;
  avgHr?: number;
  calories?: number;
  sportType?: number;
};

const num = (s: string | undefined) => {
  if (s == null) return undefined;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
};
const field = (text: string, label: string) => text.match(new RegExp(`^\\s*${label}:\\s*(.+)$`, "mi"))?.[1]?.trim();
const isoDate = (d: string) => (/^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : d);

/** Split "header\n\n2026-12-18\n...\n\n2026-12-19\n..." into dated blocks, oldest first. */
function datedBlocks(text: string, pattern: RegExp) {
  const out: Array<{ date: string; body: string }> = [];
  const matches = [...text.matchAll(pattern)];
  matches.forEach((m, i) => {
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    out.push({ date: isoDate(m[1]), body: text.slice(m.index + m[0].length, end) });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** queryDailyHealthData (metrics=all). */
export function parseDailyHealth(text: string) {
  const restingHr = num(text.match(/Resting HR \(current\):\s*(\d+)/i)?.[1]);
  const hrvBaseline = num(text.match(/HRV Baseline:\s*(\d+)/i)?.[1]);
  const days = datedBlocks(text, /^-+\s*(\d{8})\s*-+\s*$/gm).map(({ date, body }) => ({
    date,
    steps: num(body.match(/Steps:\s*([\d,]+)/i)?.[1]) ?? 0,
    calories: num(body.match(/Calories:\s*([\d,]+)/i)?.[1]) ?? 0,
    exerciseMin: num(body.match(/Exercise:\s*(\d+)/i)?.[1]) ?? 0,
    stress: num(body.match(/Average Stress:\s*(\d+)/i)?.[1]),
  }));
  return { restingHr, hrvBaseline, day: days.at(-1) };
}

/** querySleepOverview: the latest night that has data. */
export function parseSleep(text: string): FitnessSummary["sleep"] {
  const nights = datedBlocks(text, /^(\d{4}-\d{2}-\d{2})\s*$/gm).filter((b) => /Sleep Score|Main Sleep/i.test(b.body));
  const last = nights.at(-1);
  if (!last) return undefined;
  const b = last.body;
  const pct = (label: string) => num(field(b, label)?.replace("%", ""));
  return {
    date: last.date,
    score: num(field(b, "Sleep Score")),
    asleep: field(b, "Main Sleep \\(asleep\\)") ?? field(b, "Daily Sleep")?.replace(/\s*\(.*\)$/, ""),
    deep: pct("Deep Sleep Ratio"),
    light: pct("Light Sleep Ratio"),
    rem: pct("REM Ratio"),
    awake: pct("Awake Ratio"),
    window: field(b, "Main Sleep Window"),
  };
}

/** querySleepHrv: the latest official daily assessment (ignores the raw time series). */
export function parseSleepHrv(text: string): FitnessSummary["hrv"] {
  const section = text.split(/Sleep HRV Time Series/i)[0];
  const days = datedBlocks(section, /^(\d{4}-\d{2}-\d{2}):\s*$/gm)
    .map(({ date, body }) => {
      const m = body.match(/HRV Avg:\s*(\d+)\s*ms(?:\s*[—–-]\s*(.+))?/i);
      if (!m) return null;
      const range = body.match(/Normal Range:\s*(\d+)\s*-\s*(\d+)/i);
      return {
        date,
        avg: Number(m[1]),
        label: m[2]?.trim(),
        low: num(range?.[1]),
        high: num(range?.[2]),
        baseline: num(body.match(/Baseline:\s*(\d+)/i)?.[1]),
      };
    })
    .filter((d) => d !== null);
  return days.at(-1);
}

/** queryEvoLab section=recovery (current status). */
export function parseRecovery(text: string): FitnessSummary["recovery"] {
  const percent = num(field(text, "Recovery")?.replace("%", ""));
  if (percent === undefined) return undefined;
  return { percent, level: field(text, "Level"), fullIn: field(text, "Estimated Full Recovery") };
}

/** queryEvoLab section=trainingLoad: the latest day. */
export function parseTrainingLoad(text: string): FitnessSummary["load"] {
  const last = datedBlocks(text, /^(\d{4}-\d{2}-\d{2})\s*$/gm).at(-1);
  if (!last) return undefined;
  const b = last.body;
  return {
    date: last.date,
    comment: field(b, "Comment"),
    shortTerm: num(field(b, "Short-Term Load")),
    longTerm: num(field(b, "Long-Term Load")),
    ratio: num(field(b, "Load Ratio")),
  };
}

/** querySportRecords: newest first, as COROS returns them. */
export function parseWorkouts(text: string): Workout[] {
  const entries = [...text.matchAll(/^\s*\d+\.\s+(.+?)\s+[—–-]\s+(\d{4}-\d{2}-\d{2})\s*$/gm)];
  return entries.map((m, i) => {
    const end = i + 1 < entries.length ? entries[i + 1].index : text.length;
    const b = text.slice(m.index + m[0].length, end);
    return {
      name: m[1].trim(),
      date: m[2],
      duration: b.match(/Duration:\s*([\d:]+)/i)?.[1],
      distanceKm: num(b.match(/Distance:\s*([\d.]+)\s*km/i)?.[1]),
      pace: b.match(/Average Pace:\s*([\d:]+\s*\/km)/i)?.[1],
      avgHr: num(b.match(/Avg HR:\s*(\d+)/i)?.[1]),
      calories: num(b.match(/Calories:\s*(\d+)/i)?.[1]),
      sportType: num(b.match(/SportType:\s*(\d+)/i)?.[1]),
    };
  });
}

/**
 * queryTrainingSchedule. The format of a non-empty schedule isn't documented,
 * so keep its readable lines (dates and workout names), minus ids and rules.
 */
export function parseSchedule(text: string): string[] {
  if (/no training schedule/i.test(text)) return [];
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^[=-]{3,}$/.test(l) && !/plan id|idinplan|^note:/i.test(l))
    .slice(1, 13);
}
