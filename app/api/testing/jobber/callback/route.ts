import { NextRequest, NextResponse } from "next/server";
import { JOBBER_COOKIE, finishSignIn } from "@/lib/testing/jobber";
import { pageAdmin } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// Jobber sends the admin back here once they've allowed access.
export async function GET(request: NextRequest) {
  await pageAdmin();
  const back = (query: string) => {
    const response = NextResponse.redirect(new URL(`/testing?${query}`, request.url));
    response.cookies.delete({ name: JOBBER_COOKIE, path: "/api/testing/jobber" });
    return response;
  };
  const params = request.nextUrl.searchParams;
  const [state, verifier] = (request.cookies.get(JOBBER_COOKIE)?.value ?? "").split(".");
  if (!state || !verifier || params.getAll("state").length !== 1 || params.get("state") !== state) return back("error=state");
  const code = params.get("code");
  if (!code) return back("error=denied");
  try {
    await finishSignIn(code, verifier);
  } catch (err) {
    console.error("Jobber connection failed:", err);
    return back("error=token");
  }
  return back("connected=1");
}
