import { NextResponse } from "next/server";
import { SCOPES, redirectUri, spotifyConfigured } from "@/lib/spotify";

/** Starts "Connect Spotify": sends the browser to Spotify's sign-in page. */
export async function GET(request: Request) {
  if (!spotifyConfigured()) return NextResponse.json({ error: "Spotify app keys are not set" }, { status: 400 });
  const state = crypto.randomUUID();
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: process.env.SPOTIFY_CLIENT_ID!,
    scope: SCOPES.join(" "),
    redirect_uri: redirectUri(request),
    state,
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("spotify_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
  return res;
}
