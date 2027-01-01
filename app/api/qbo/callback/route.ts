import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { QBO_STATE_COOKIE, completeConnection } from "@/lib/qbo";
import { getAccess } from "@/lib/permissions";

// Intuit redirects here after the admin approves (or cancels) the connection.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const back = (query: string) => {
    const response = NextResponse.redirect(new URL(`/settings/quickbooks?${query}`, request.url));
    response.cookies.delete({ name: QBO_STATE_COOKIE, path: "/api/qbo" });
    return response;
  };

  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", request.url));
  if (!(await getAccess(session.userId)).admin) return NextResponse.redirect(new URL("/", request.url));

  // User clicked Cancel / Disconnect on Intuit's consent screen.
  if (params.get("error")) return back("error=denied");

  const expectedState = request.cookies.get(QBO_STATE_COOKIE)?.value;
  const state = params.get("state");
  if (!expectedState || !state || state !== expectedState) return back("error=state");

  const code = params.get("code");
  const realmId = params.get("realmId");
  if (!code || !realmId) return back("error=missing_code");

  try {
    await completeConnection({ code, realmId, connectedByUserId: session.userId });
  } catch (err) {
    console.error("QuickBooks connection failed:", err);
    return back("error=token");
  }
  return back("connected=1");
}
