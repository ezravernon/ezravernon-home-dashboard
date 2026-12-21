import { NextResponse, type NextRequest } from "next/server";
import { finishLogin, redirectUri } from "@/lib/coros";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const redirect = redirectUri(request);
  const back = (status: string) => {
    const res = NextResponse.redirect(new URL(`/settings?coros=${status}#fitness`, redirect));
    res.cookies.delete("coros_auth");
    return res;
  };
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = request.cookies.get("coros_auth")?.value;
  if (!code || !state || !cookie) return back("failed");
  try {
    await finishLogin(code, cookie, state, redirect);
    return back("connected");
  } catch (e) {
    console.error("[coros] callback", e);
    return back("failed");
  }
}
