import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, redirectUri } from "@/lib/spotify";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const back = (status: string) => {
    const res = NextResponse.redirect(new URL(`/settings?spotify=${status}#spotify`, redirectUri(request)));
    res.cookies.delete("spotify_state");
    return res;
  };
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== request.cookies.get("spotify_state")?.value) return back("failed");
  try {
    await exchangeCode(code, redirectUri(request));
    return back("connected");
  } catch {
    return back("failed");
  }
}
