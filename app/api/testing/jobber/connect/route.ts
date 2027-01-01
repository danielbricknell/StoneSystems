import { NextResponse } from "next/server";
import { JOBBER_COOKIE, jobberConfigured, startSignIn } from "@/lib/testing/jobber";
import { pageAdmin } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// "Connect to Jobber" (admins only): off to Jobber to
// approve read-only access. The cookie ties the answer to this browser.
export async function GET(request: Request) {
  await pageAdmin();
  if (!jobberConfigured()) return NextResponse.redirect(new URL("/testing?error=not_configured", request.url));
  const { url, state, verifier } = startSignIn();
  const response = NextResponse.redirect(url);
  response.cookies.set(JOBBER_COOKIE, `${state}.${verifier}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/testing/jobber",
    maxAge: 10 * 60,
  });
  return response;
}
