"use client";

import { useEffect, useState } from "react";
import { api, useApi } from "@/lib/client";
import type { NowPlaying } from "@/lib/spotify";

export const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

export type Command =
  | { action: "play"; uri?: string; uris?: string[]; deviceId?: string }
  | { action: "pause" | "next" | "previous" }
  | { action: "seek" | "volume" | "skip"; value: number }
  | { action: "shuffle"; on: boolean }
  | { action: "repeat"; mode: NowPlaying["repeat"] }
  | { action: "transfer"; deviceId: string };

/** What each command changes straight away, before Spotify confirms it. */
function expected(d: NowPlaying, c: Command): Partial<NowPlaying> {
  switch (c.action) {
    case "play":
      return c.uri || c.uris ? {} : { playing: true, fetchedAt: Date.now() };
    case "pause":
      return { playing: false, progressMs: d.progressMs + (d.playing ? Date.now() - d.fetchedAt : 0) };
    case "seek":
      return { progressMs: c.value, fetchedAt: Date.now() };
    case "volume":
      return { device: d.device && { ...d.device, volume: c.value } };
    case "shuffle":
      return { shuffle: c.on };
    case "repeat":
      return { repeat: c.mode };
    default:
      return {};
  }
}

/** Player state and controls, shared by the widget and the full page. The progress ticks locally between polls. */
export function useSpotify(refreshMs: number) {
  const { data, reload, setData } = useApi<NowPlaying>("/api/spotify/player", refreshMs);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(() => Date.now());
  const playing = !!data?.playing;
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [playing]);

  async function control(command: Command) {
    setError("");
    setData((d) => d && { ...d, ...expected(d, command) });
    try {
      await api("/api/spotify/control", { body: { deviceId: data?.device?.id ?? undefined, ...command } });
    } catch (e) {
      setError((e as Error).message);
    }
    // Spotify takes a moment to report the new state.
    setTimeout(reload, 700);
  }

  const duration = data?.track?.durationMs ?? 0;
  const progress = data?.track ? Math.min(duration, data.progressMs + (playing ? Math.max(0, tick - data.fetchedAt) : 0)) : 0;
  return { data, playing, progress, duration, error, control };
}
