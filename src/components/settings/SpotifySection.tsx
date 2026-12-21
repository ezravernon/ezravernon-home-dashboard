"use client";

import { useSearchParams } from "next/navigation";
import { api, useApi } from "@/lib/client";
import type { NowPlaying } from "@/lib/spotify";

export function SpotifySection() {
  const { data, reload } = useApi<NowPlaying>("/api/spotify/player", 60_000);
  const status = useSearchParams().get("spotify");
  if (!data) return <p className="muted small">Checking…</p>;
  if (!data.configured) {
    return (
      <p className="small muted">
        Spotify app keys aren&apos;t set yet. Follow “Spotify” in <code>docs/setup.md</code>: create an app at
        developer.spotify.com, then add <code>SPOTIFY_CLIENT_ID</code> and <code>SPOTIFY_CLIENT_SECRET</code> in Vercel.
      </p>
    );
  }
  return (
    <div className="row">
      <p className="grow small">
        {data.connected ? "Connected. The widget controls whichever device is playing." : "Not connected."}
        {status === "failed" && <span className="error"> Spotify sign-in didn&apos;t complete. Try again.</span>}
      </p>
      {data.connected ? (
        <button className="btn" onClick={async () => { await api("/api/spotify/disconnect", { method: "POST" }); reload(); }}>
          Disconnect
        </button>
      ) : (
        <a className="btn primary" href="/api/spotify/login">Connect Spotify</a>
      )}
    </div>
  );
}
