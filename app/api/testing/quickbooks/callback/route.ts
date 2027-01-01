import { NextRequest, NextResponse } from "next/server";
import { REAL_QBO_COOKIE, finishSignIn } from "@/lib/testing/quickbooks";
import { pageAdmin } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// QuickBooks sends the admin back here once they've allowed access.
export async function GET(request: NextRequest) {
  await pageAdmin();
  const back = (query: string) => {
    const response = NextResponse.redirect(new URL(`/testing?${query}`, request.url));
    response.cookies.delete({ name: REAL_QBO_COOKIE, path: "/api/testing/quickbooks" });
    return response;
  };
  const params = request.nextUrl.searchParams;
  const state = request.cookies.get(REAL_QBO_COOKIE)?.value;
  if (!state || params.getAll("state").length !== 1 || params.get("state") !== state) return back("error=qb_state");
  const code = params.get("code");
  const realmId = params.get("realmId");
  if (!code || !realmId || !/^\d+$/.test(realmId)) return back("error=qb_denied");
  try {
    await finishSignIn(code, realmId);
  } catch (err) {
    console.error("Connecting the real QuickBooks failed:", err);
    return back("error=qb_token");
  }
  return back("qb_connected=1");
}
