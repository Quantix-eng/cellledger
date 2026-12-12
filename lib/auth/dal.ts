// Data access layer for the admin: the real authorisation check. proxy.ts only redirects early;
// every admin page, Server Action and route handler calls one of these itself.
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SESSION_COOKIE, SESSION_TTL_S, sessionSecret, signSession, verifySessionToken } from "./session";

/** Why the admin cannot be used at all (missing configuration), or null when it can. */
export function authConfigProblem(): string | null {
  if (!process.env.ADMIN_PASSWORD) return "ADMIN_PASSWORD is not set on the server.";
  if (!sessionSecret()) return "SESSION_SECRET is not set on the server, or is shorter than 32 characters.";
  return null;
}

export const isAdmin = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySessionToken(token, sessionSecret());
});

/** For pages and Server Actions: sends a visitor without a valid session to the login page. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}

/** Constant-time comparison: hashing first gives both sides the same length. */
export function passwordMatches(given: string) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function startSession() {
  const secret = sessionSecret();
  if (!secret) throw new Error("SESSION_SECRET missing");
  (await cookies()).set(SESSION_COOKIE, await signSession(secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_S,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Client address for the login throttle (Vercel sets x-forwarded-for). */
export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/**
 * For route handlers that change state: the request must come from this site (Origin check on
 * top of the SameSite=Lax cookie). Returns false for a cross-site request.
 */
export async function sameOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
