"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icons";
import { MorphPopover } from "../MorphPopover";
import { PageHead } from "../PageHead";
import { useApi } from "@/lib/client";
import type { SpotifyLibrary, SpotifyTile } from "@/lib/spotify";
import { mmss, useSpotify } from "./useSpotify";

const TABS = { queue: "Up next", playlists: "Playlists", recent: "Recent" } as const;
type Tab = keyof typeof TABS;
const EMPTY: Record<Tab, string> = {
  queue: "Nothing queued.",
  playlists: "No playlists yet.",
  recent: "Nothing played recently.",
};

/** Full-screen Spotify: big artwork, every playback control, speakers, queue, playlists and recents. */
export function SpotifyPage() {
  const { data, playing, progress, duration, error, control } = useSpotify(5_000);
  const { data: library, reload: reloadLibrary } = useApi<SpotifyLibrary>(data?.connected ? "/api/spotify/library" : null, 60_000);
  const [tab, setTab] = useState<Tab>("queue");
  const track = data?.track;

  // A new song means a new queue.
  const song = track ? `${track.name}|${track.artists}` : "";
  useEffect(() => {
    reloadLibrary();
  }, [song, reloadLibrary]);

  if (!data) return <div className="page"><PageHead title="Spotify" /><p className="muted">Loading…</p></div>;
  if (!data.connected) {
    return (
      <div className="page">
        <PageHead title="Spotify" />
        <p className="muted">Spotify isn&apos;t connected yet.</p>
        <Link className="btn" href="/settings#spotify" style={{ alignSelf: "flex-start" }}>Set up in Settings</Link>
      </div>
    );
  }

  const devices = library?.devices ?? [];
  /** With nothing playing anywhere, start on the first speaker Spotify knows about. */
  const deviceId = data.device?.id ?? devices.find((d) => d.active)?.id ?? devices[0]?.id;
  const tiles = library?.[tab] ?? [];
  function play(i: number) {
    if (tab === "queue") control({ action: "skip", value: i + 1 });
    else if (tab === "playlists") control({ action: "play", uri: tiles[i].uri, deviceId });
    else control({ action: "play", uris: tiles.slice(i).map((t) => t.uri), deviceId });
  }
  const blocked = library?.needsReconnect && tab !== "queue" && !tiles.length;

  return (
    <div className="sp">
      {track?.image && <div className="sp-glow" style={{ backgroundImage: `url(${track.image})` }} />}
      <PageHead title="Spotify">
        <MorphPopover
          className="btn"
          ariaLabel="Choose speaker"
          trigger={<><Icon name="speaker" size={16} /> {data.device?.name ?? "Choose speaker"} <Icon name="down" size={14} /></>}
        >
          {(close) => (
            <>
              {devices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  role="menuitem"
                  className="morph-item"
                  onClick={() => {
                    if (d.id !== data.device?.id) control({ action: "transfer", deviceId: d.id });
                    close();
                  }}
                >
                  <span className="grow">{d.name} <span className="small muted">{d.type}</span></span>
                  {d.id === data.device?.id && <Icon name="check" size={16} />}
                </button>
              ))}
              {!devices.length && <p className="small muted morph-note">Open Spotify on a speaker, phone or computer and it will show here.</p>}
            </>
          )}
        </MorphPopover>
      </PageHead>

      <div className="sp-body">
        <section className="sp-player">
          <div className="sp-art">
            {/* eslint-disable-next-line @next/next/no-img-element -- Spotify's own cover image */}
            {track?.imageLarge ? <img src={track.imageLarge} alt="" draggable={false} /> : <Icon name="music" size={80} />}
          </div>
          <div className="sp-title">{track?.name ?? "Nothing playing"}</div>
          <div className="sp-artist muted">{track ? [track.artists, track.album].filter(Boolean).join(" · ") : "Pick a playlist to start."}</div>
          <div className="sp-seek">
            <span>{mmss(progress)}</span>
            <Slider key={song} label="Position" value={progress} max={duration || 1} disabled={!track} onCommit={(value) => control({ action: "seek", value })} />
            <span>{mmss(duration)}</span>
          </div>
          <div className="sp-controls">
            <button className={`icon-btn ${data.shuffle ? "lit" : ""}`} aria-pressed={data.shuffle} onClick={() => control({ action: "shuffle", on: !data.shuffle })} aria-label="Shuffle">
              <Icon name="shuffle" size={20} />
            </button>
            <button className="icon-btn" onClick={() => control({ action: "previous" })} aria-label="Previous"><Icon name="prev" size={22} /></button>
            <button className="icon-btn on sp-play" onClick={() => control({ action: playing ? "pause" : "play" })} aria-label={playing ? "Pause" : "Play"}>
              <Icon name={playing ? "pause" : "play"} size={30} />
            </button>
            <button className="icon-btn" onClick={() => control({ action: "next" })} aria-label="Next"><Icon name="next" size={22} /></button>
            <button
              className={`icon-btn ${data.repeat !== "off" ? "lit" : ""}`}
              onClick={() => control({ action: "repeat", mode: data.repeat === "off" ? "context" : data.repeat === "context" ? "track" : "off" })}
              aria-label={{ off: "Repeat is off", context: "Repeating all", track: "Repeating this song" }[data.repeat]}
            >
              <Icon name="repeat" size={20} />
              {data.repeat === "track" && <b className="sp-one">1</b>}
            </button>
          </div>
          {data.device?.volume != null && (
            <div className="sp-seek">
              <Icon name="volume" size={18} />
              <Slider key={data.device.id} label="Volume" value={data.device.volume} max={100} onCommit={(value) => control({ action: "volume", value })} />
            </div>
          )}
          {error && <p className="error">{error}</p>}
        </section>

        <section className="card sp-side">
          <div className="segmented">
            {(Object.keys(TABS) as Tab[]).map((t) => (
              <button key={t} className={t === tab ? "on" : ""} onClick={() => setTab(t)}>{TABS[t]}</button>
            ))}
          </div>
          <div className="scroll sp-list" key={tab}>
            {blocked && (
              <div className="stack">
                <p className="muted">Playlists and recent songs need one more permission from Spotify.</p>
                <a className="btn primary" href="/api/spotify/login" style={{ alignSelf: "flex-start" }}>Reconnect Spotify</a>
              </div>
            )}
            {!blocked && !tiles.length && <p className="muted">{library ? EMPTY[tab] : "Loading…"}</p>}
            {tiles.map((t, i) => <Row key={`${t.uri}-${i}`} tile={t} onPlay={() => play(i)} />)}
          </div>
        </section>
      </div>
    </div>
  );
}

function Row({ tile, onPlay }: { tile: SpotifyTile; onPlay: () => void }) {
  return (
    <button className="sp-row" onClick={onPlay}>
      <span className="sp-thumb">
        {/* eslint-disable-next-line @next/next/no-img-element -- small Spotify cover */}
        {tile.image ? <img src={tile.image} alt="" loading="lazy" draggable={false} /> : <Icon name="music" />}
      </span>
      <span className="grow">
        <span className="sp-row-name">{tile.name}</span>
        <span className="small muted">{tile.detail}</span>
      </span>
      <Icon name="play" size={16} />
    </button>
  );
}

/** A range that follows the finger and only reports the value when it's let go. */
function Slider({ label, value, max, disabled, onCommit }: { label: string; value: number; max: number; disabled?: boolean; onCommit: (v: number) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });
  useEffect(() => {
    // React's onChange is the "input" event; the DOM's "change" fires once, on release.
    const el = input.current!;
    const onChange = () => {
      setDragging(null);
      commit.current(Number(el.value));
    };
    el.addEventListener("change", onChange);
    return () => el.removeEventListener("change", onChange);
  }, []);
  const shown = dragging ?? value;
  return (
    <input
      ref={input}
      type="range"
      aria-label={label}
      min={0}
      max={Math.round(max)}
      value={Math.round(shown)}
      disabled={disabled}
      onChange={(e) => setDragging(Number(e.target.value))}
    />
  );
}
