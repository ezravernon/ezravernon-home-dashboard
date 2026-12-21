import { describe, expect, it } from "vitest";
import {
  parseDailyHealth,
  parseRecovery,
  parseSchedule,
  parseSleep,
  parseSleepHrv,
  parseTrainingLoad,
  parseWorkouts,
} from "@/lib/coros-parse";

// Shapes copied from the COROS MCP tools' answers; the numbers are made up.
const health = `Daily Health Data — Last 2 days | Resting HR (current): 52 bpm | HRV Baseline: 48 ms
Note: sleep entries are dated by their wake-up day.

--- 20261220 ---
Steps: 8,120 | Calories: 2100 kcal | Exercise: 45 min
Average Stress: 31
Heart Rate: No data

--- 20261221 ---
Steps: 1,204 | Calories: 640 kcal | Exercise: 0 min
Average Stress: No data`;

const sleep = `Sleep Overview
========================
Note: each record below is dated by its wake-up day.

2026-12-20
Sleep Score: 77
Daily Sleep: 7h 10min (incl. naps)
Main Sleep (asleep): 7h 2min
Deep Sleep Ratio: 20%
Light Sleep Ratio: 55%
REM Ratio: 19%
Awake Ratio: 6%
Main Sleep Window: 2026-12-19 23:10 - 2026-12-20 06:40

2026-12-21
Sleep detail for this day is not available yet.`;

const hrv = `Sleep HRV — 2026-12-19 to 2026-12-21
========================

HRV Assessment — Last 3 days
========================

2026-12-19:
  HRV Avg: 61 ms — Normal
  Normal Range: 55 - 70 ms
  Baseline: 62 ms

2026-12-20:
  HRV Avg: 50 ms — Below normal
  Normal Range: 55 - 70 ms
  Baseline: 62 ms

Sleep HRV Time Series — Last 3 days
========================

2026-12-20:
  timestamp=1797577790, timezone=-28, hrv=44 ms, status=4, confidence=100000`;

const workouts = `Sport Records — 2026-12-07 to 2026-12-21 (2 records)
========================

1. Run — 2026-12-20
   Location: Dallas Road
   Duration: 42:10 | Distance: 8.02 km
   Average Pace: 5:15 /km | Avg HR: 151 bpm | Calories: 610 kcal
   LabelId: 1 | SportType: 100

2. Strength — 2026-12-18
   Location: Strength
   Duration: 39:29 | Sets: 2
 | Avg HR: 114 bpm | Calories: 253 kcal
   LabelId: 2 | SportType: 402`;

describe("COROS text parsers", () => {
  it("reads daily health, latest day last", () => {
    const r = parseDailyHealth(health);
    expect(r.restingHr).toBe(52);
    expect(r.hrvBaseline).toBe(48);
    expect(r.day).toEqual({ date: "2026-12-21", steps: 1204, calories: 640, exerciseMin: 0, stress: undefined });
  });

  it("reads the latest night that has sleep data", () => {
    const s = parseSleep(sleep)!;
    expect(s.date).toBe("2026-12-20");
    expect(s.score).toBe(77);
    expect(s.asleep).toBe("7h 2min");
    expect([s.deep, s.light, s.rem, s.awake]).toEqual([20, 55, 19, 6]);
  });

  it("reads the latest HRV assessment and ignores the time series", () => {
    expect(parseSleepHrv(hrv)).toEqual({ date: "2026-12-20", avg: 50, label: "Below normal", low: 55, high: 70, baseline: 62 });
  });

  it("reads recovery and training load", () => {
    expect(parseRecovery("Recovery Status\n=====\n\nRecovery: 85%\nLevel: Fresh\nEstimated Full Recovery: 4h")).toEqual({
      percent: 85,
      level: "Fresh",
      fullIn: "4h",
    });
    const load = parseTrainingLoad(
      "Training Load Assessment\n=====\n\n2026-12-21\nComment: Optimal\nShort-Term Load: 60\nLong-Term Load: 55\nLoad Ratio: 1.09\n\n2026-12-20\nComment: Decreasing\nShort-Term Load: 20\nLong-Term Load: 50\nLoad Ratio: 0.40",
    );
    expect(load).toEqual({ date: "2026-12-21", comment: "Optimal", shortTerm: 60, longTerm: 55, ratio: 1.09 });
  });

  it("reads workouts", () => {
    const w = parseWorkouts(workouts);
    expect(w).toHaveLength(2);
    expect(w[0]).toMatchObject({ name: "Run", date: "2026-12-20", duration: "42:10", distanceKm: 8.02, pace: "5:15 /km", avgHr: 151, sportType: 100 });
    expect(w[1]).toMatchObject({ name: "Strength", distanceKm: undefined, avgHr: 114, calories: 253 });
  });

  it("handles empty answers", () => {
    expect(parseSchedule("No training schedule found.")).toEqual([]);
    expect(parseSleep("Sleep Overview\n\n2026-12-21\nSleep detail for this day is not available yet.")).toBeUndefined();
    expect(parseRecovery("")).toBeUndefined();
    expect(parseWorkouts("Sport Records — none")).toEqual([]);
  });
});
