import { NextRequest, NextResponse } from "next/server";
import { continueCopy, startCopy } from "@/lib/testing/copy";
import { jobberConnection } from "@/lib/testing/jobber";
import { pageAdmin } from "@/lib/permissions";

// "Copy now" (admins only). Does a part and says how far it
// is; the page asks again until it's complete.
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const PART_MS = 8_000;

export async function POST(request: NextRequest) {
  await pageAdmin();
  if (!(await jobberConnection())) return NextResponse.json({ error: "Jobber isn't connected." }, { status: 400 });
  const { runId } = (await request.json().catch(() => ({}))) as { runId?: unknown };
  const until = new Date(Date.now() + PART_MS);
  if (typeof runId === "string" && /^[0-9a-f-]{36}$/.test(runId)) return NextResponse.json(await continueCopy(runId, until));
  const run = await startCopy();
  // Someone else's copy is running: only say how far it is.
  return NextResponse.json(await continueCopy(run.runId, run.busy ? new Date(0) : until));
}
