"use client";

import Link from "next/link";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icons";
import { mmss, useSpotify } from "@/components/spotify/useSpotify";

/** Now playing on the household Spotify account, with play / pause / skip for the active device. */
export default function SpotifyWidget() {
  const { data, playing, progress, error, control } = useSpotify(15_000);

  if (!data) return <Card title="Spotify"><p className="muted small">Loading…</p></Card>;
  if (!data.configured || !data.connected) {
    return (
      <Card title="Spotify">
        <p className="muted small">Spotify isn&apos;t connected yet.</p>
        <Link className="btn" href="/settings#spotify" style={{ alignSelf: "flex-start", marginTop: 8 }}>Set up in Settings</Link>
      </Card>
    );
  }

  const track = data.track;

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
          <button className="icon-btn" onClick={() => control({ action: "previous" })} aria-label="Previous"><Icon name="prev" size={18} /></button>
          <button className="icon-btn on spotify-play" onClick={() => control({ action: playing ? "pause" : "play" })} aria-label={playing ? "Pause" : "Play"}>
            <Icon name={playing ? "pause" : "play"} size={20} />
          </button>
          <button className="icon-btn" onClick={() => control({ action: "next" })} aria-label="Next"><Icon name="next" size={18} /></button>
        </div>
        {error && <div className="error small">{error}</div>}
      </div>
    </section>
  );
}
