"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icons";
import { api, useApi } from "@/lib/client";
import type { NowPlaying } from "@/lib/spotify";

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/** Now playing on the household Spotify account, with play / pause / skip for the active device. */
export default function SpotifyWidget() {
  // Every 15 s; the progress bar ticks locally in between.
  const { data, reload, setData } = useApi<NowPlaying>("/api/spotify/player", 15_000);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(() => Date.now());
  const playing = !!data?.playing;
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [playing]);

  if (!data) return <Card title="Spotify"><p className="muted small">Loading…</p></Card>;
  if (!data.configured || !data.connected) {
    return (
      <Card title="Spotify">
        <p className="muted small">Spotify isn&apos;t connected yet.</p>
        <Link className="btn" href="/settings#spotify" style={{ alignSelf: "flex-start", marginTop: 8 }}>Set up in Settings</Link>
      </Card>
    );
  }

  async function control(action: "play" | "pause" | "next" | "previous") {
    setError("");
    if (action === "play" || action === "pause") setData((d) => d && { ...d, playing: action === "play", fetchedAt: Date.now() });
    try {
      await api("/api/spotify/control", { body: { action, deviceId: data?.device?.id } });
    } catch (e) {
      setError((e as Error).message);
    }
    setTimeout(reload, 600);
  }

  const track = data.track;
  const progress = track ? Math.min(track.durationMs, data.progressMs + (playing ? Math.max(0, tick - data.fetchedAt) : 0)) : 0;

  return (
    <section className="card widget spotify">
      <div className="spotify-art">
        {/* eslint-disable-next-line @next/next/no-img-element -- small Spotify cover, no optimisation needed */}
        {track?.image ? <img src={track.image} alt="" /> : <Icon name="music" size={36} />}
      </div>
      <div className="spotify-info">
        <div className="spotify-head small muted">
          <Icon name="music" size={14} /> {data.device ? `${playing ? "Playing" : "Paused"} on ${data.device.name}` : "Nothing playing"}
        </div>
        <div className="spotify-title">{track?.name ?? "Nothing playing"}</div>
        <div className="spotify-artist muted">{track?.artists}</div>
        {track && (
          <div className="spotify-progress">
            <span>{mmss(progress)}</span>
            <div className="bar"><i style={{ width: `${(progress / track.durationMs) * 100}%` }} /></div>
            <span>{mmss(track.durationMs)}</span>
          </div>
        )}
        <div className="spotify-controls">
          <button className="icon-btn" onClick={() => control("previous")} aria-label="Previous"><Icon name="prev" size={18} /></button>
          <button className="icon-btn on spotify-play" onClick={() => control(playing ? "pause" : "play")} aria-label={playing ? "Pause" : "Play"}>
            <Icon name={playing ? "pause" : "play"} size={20} />
          </button>
          <button className="icon-btn" onClick={() => control("next")} aria-label="Next"><Icon name="next" size={18} /></button>
        </div>
        {error && <div className="error small">{error}</div>}
      </div>
    </section>
  );
}
