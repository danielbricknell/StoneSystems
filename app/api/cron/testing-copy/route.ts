import { NextRequest, NextResponse } from "next/server";
import { continueCopy, continueInBackground, dailyCopyDue, startCopy } from "@/lib/testing/copy";

// The daily copy of Jobber, a part at a time: each part asks for the next.
// Started by the QuickBooks keep-alive. Does nothing when no copy is due.
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const PART_MS = 35_000;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const until = new Date(Date.now() + PART_MS);
  if (!(await dailyCopyDue())) return NextResponse.json({ result: "not due" });
  const run = await startCopy({ carryOn: request.nextUrl.searchParams.get("run") });
  if (run.busy) return NextResponse.json({ result: "busy" });
  const { state } = await continueCopy(run.runId, until);
  if (state === "more") await continueInBackground(request.nextUrl.origin, run.runId);
  return NextResponse.json({ result: state });
}
