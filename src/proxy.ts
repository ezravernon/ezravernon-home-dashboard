import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, cookieOptions, createSessionToken, verifySessionToken } from "@/lib/auth";

/** Everything except the login page needs the household session cookie. */
export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);
  if (!session) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
  const res = NextResponse.next();
  // Keep the iPad signed in indefinitely: renew the cookie once a week.
  if (session.iat && Date.now() / 1000 - session.iat > 60 * 60 * 24 * 7) {
    res.cookies.set(SESSION_COOKIE, await createSessionToken(), cookieOptions);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/|login|api/auth/|manifest.webmanifest|icon|apple-icon|favicon).*)"],
};
