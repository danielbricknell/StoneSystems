import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { SESSION_COOKIE } from "@/lib/session-cookie";

// /logo.png (nav image) and /icon.png (Next's generated favicon route) are
// public so they render on the public /login and /request-service pages
// too — unlike job attachments under /uploads, which stay gated behind a
// session on purpose.
const PUBLIC_PATHS = [
  "/login",
  "/api/health",
  "/api/cron",
  // QuickBooks calls this; requests are checked with Intuit's signature.
  "/api/qbo/webhook",
  // The off-site backup copy calls this; requests are checked against
  // BACKUP_COPY_KEY (lib/backup-copy-auth.ts).
  "/api/backup-copy",
  "/request-service",
  // A customer's own page of a quote; the link has a secret (lib/quote-link.ts).
  "/view-quote",
  "/logo.png",
  "/icon.png",
  // In emails (lib/email.ts).
  "/email-logo.png",
  // Installable app: the browser fetches these without a session.
  "/manifest.webmanifest",
  "/sw.js",
  "/offline.html",
  "/icons",
];

function getSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return new TextEncoder().encode(secret);
}

async function isSignedIn(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    return typeof payload.userId === "string";
  } catch {
    return false;
  }
}

// Only whether someone is signed in. What they may see is checked by every
// page, action and route itself (lib/permissions.ts), because it's kept in
// the database, which can't be read here.
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return NextResponse.next();
  }
  if (!(await isSignedIn(request))) return NextResponse.redirect(new URL("/login", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
