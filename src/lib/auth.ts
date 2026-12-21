import { SignJWT, jwtVerify } from "jose";

/**
 * One household login. The password lives in the HOUSEHOLD_PASSWORD env var.
 * The session cookie is signed with a key derived from that password (plus the
 * optional AUTH_SECRET), so changing the password signs every device out.
 */
export const SESSION_COOKIE = "hd_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 400; // ~13 months, renewed on use

async function key(): Promise<Uint8Array> {
  const password = process.env.HOUSEHOLD_PASSWORD ?? (process.env.NODE_ENV === "production" ? "" : "dev");
  if (!password) throw new Error("HOUSEHOLD_PASSWORD is not set");
  const data = new TextEncoder().encode(`hd-session:${password}:${process.env.AUTH_SECRET ?? ""}`);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ h: 1 })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(await key());
}

export async function verifySessionToken(token: string | undefined): Promise<{ iat?: number } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await key());
    return payload;
  } catch {
    return null;
  }
}

export async function checkPassword(input: string): Promise<boolean> {
  const expected = process.env.HOUSEHOLD_PASSWORD ?? (process.env.NODE_ENV === "production" ? "" : "dev");
  if (!expected) return false;
  // Compare hashes so the comparison time doesn't depend on the input.
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(input)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE,
};
