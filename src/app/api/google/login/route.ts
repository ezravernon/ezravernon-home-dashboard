import { NextResponse } from "next/server";
import { SCOPES, googleConfigured, redirectUri } from "@/lib/google/client";

/** Starts "Connect Google": sends the browser to Google's sign-in page. */
export async function GET(request: Request) {
  if (!googleConfigured()) return NextResponse.json({ error: "Google app keys are not set" }, { status: 400 });
  const state = crypto.randomUUID();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: process.env.GOOGLE_CLIENT_ID!,
    scope: SCOPES.join(" "),
    redirect_uri: redirectUri(request),
    // Both are needed to get a sign-in that lasts.
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("google_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
  return res;
}
