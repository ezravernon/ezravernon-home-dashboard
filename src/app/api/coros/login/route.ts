import { NextResponse } from "next/server";
import { redirectUri, startLogin } from "@/lib/coros";

/** Starts "Connect COROS": sends the browser to the COROS sign-in page. */
export async function GET(request: Request) {
  const redirect = redirectUri(request);
  try {
    const { url, cookie } = await startLogin(redirect);
    const res = NextResponse.redirect(url);
    res.cookies.set("coros_auth", cookie, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
    return res;
  } catch (e) {
    console.error("[coros] login", e);
    return NextResponse.redirect(new URL("/settings?coros=failed#fitness", redirect));
  }
}
