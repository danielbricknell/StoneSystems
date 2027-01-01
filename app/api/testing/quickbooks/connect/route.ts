import { NextResponse } from "next/server";
import { REAL_QBO_COOKIE, realQuickBooksConfigured, startSignIn } from "@/lib/testing/quickbooks";
import { pageAdmin } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// "Connect to QuickBooks" on the Testing page (admins only).
// The cookie ties the answer to this browser.
export async function GET(request: Request) {
  await pageAdmin();
  if (!realQuickBooksConfigured()) return NextResponse.redirect(new URL("/testing?error=qb_not_configured", request.url));
  const { url, state } = startSignIn();
  const response = NextResponse.redirect(url);
  response.cookies.set(REAL_QBO_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/testing/quickbooks",
    maxAge: 10 * 60,
  });
  return response;
}
