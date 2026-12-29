import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { isAdminRole, isFieldTechRole } from "@/lib/roles";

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
  "/logo.png",
  "/icon.png",
  // Installable app: the browser fetches these without a session.
  "/manifest.webmanifest",
  "/sw.js",
  "/offline.html",
  "/icons",
];

// Field Techs get "job details, schedule, notes, and time entry only" per
// the spec (plus their own expenses) — everything else (customers, quotes, invoices, inventory,
// team/service-request management) is out of reach even by direct URL.
// "/visits" and "/api/field" are My Visits and the copy of it kept on the
// phone for offline working. "/more" is the phone's More tab.
const FIELD_TECH_ALLOWED_PREFIXES = ["/jobs", "/schedule", "/time", "/expenses", "/search", "/visits", "/more", "/api/field", "/api/files"];

function getSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return new TextEncoder().encode(secret);
}

async function getSessionRole(request: NextRequest): Promise<string | null> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    return typeof payload.roleName === "string" ? payload.roleName : null;
  } catch {
    return null;
  }
}

function isFieldTechAllowed(pathname: string): boolean {
  if (pathname === "/") return true;
  return FIELD_TECH_ALLOWED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return NextResponse.next();
  }

  const roleName = await getSessionRole(request);
  if (!roleName) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (isFieldTechRole(roleName) && !isFieldTechAllowed(pathname)) {
    return NextResponse.redirect(new URL("/jobs", request.url));
  }

  // manage_users is Admin-only in every seeded role but Admin itself;
  // Settings (incl. QuickBooks) are Admin-only too.
  const adminOnly = ["/users", "/settings", "/quickbooks", "/api/qbo", "/api/backups", "/testing", "/api/testing"].some((prefix) => pathname.startsWith(prefix));
  if (adminOnly && !isAdminRole(roleName)) {
    return NextResponse.redirect(new URL("/jobs", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
