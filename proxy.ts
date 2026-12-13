// Optimistic check only: sends visitors without a valid admin cookie to the login page before
// any admin page renders. The real check is in lib/auth/dal.ts, called by every admin page,
// Server Action and route handler.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionSecret, verifySessionToken } from "@/lib/auth/session";

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // The login page and the sandbox (simulated dashboard, no session, no data written) are public.
  if (pathname === "/admin/login" || pathname === "/admin/sandbox") return NextResponse.next();
  const ok = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value, sessionSecret());
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Log in to the admin dashboard first." }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/admin/login", req.nextUrl));
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/api/admin/:path*"],
};
