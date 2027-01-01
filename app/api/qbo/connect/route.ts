import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { QBO_STATE_COOKIE, authorizeUrl, newOAuthState, qboConfig } from "@/lib/qbo";
import { getAccess } from "@/lib/permissions";

// Starts "Connect to QuickBooks": sends an admin to Intuit to approve access.
// A random state value is kept in a short-lived cookie and checked in the
// callback so the response can't be forged.
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", request.url));
  if (!(await getAccess(session.userId)).admin) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (!qboConfig()) {
    return NextResponse.redirect(new URL("/settings/quickbooks?error=not_configured", request.url));
  }

  const state = newOAuthState();
  const response = NextResponse.redirect(authorizeUrl(state));
  response.cookies.set(QBO_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/qbo",
    maxAge: 10 * 60,
  });
  return response;
}
