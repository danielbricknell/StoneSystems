import { NextRequest, NextResponse } from "next/server";
import { getBackupStatus, runBackup } from "@/lib/backup";
import { getSetting } from "@/lib/settings";

// A nightly backup is skipped if the last backup was also a nightly one, made
// this recently, so calling this route again (by hand, or by anyone while
// CRON_SECRET isn't set) can't pile up copies. One made with Back Up Now
// doesn't count: work done after it still needs saving that night.
const MIN_GAP_MS = 20 * 60 * 60 * 1000;

// Called once a night by Vercel Cron (see vercel.json). If CRON_SECRET is set
// in the hosting environment, Vercel sends it as a Bearer token and anything
// else is refused. The response never includes any data.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const settings = await getSetting("backups");
  if (!settings.enabled) return NextResponse.json({ result: "disabled" });

  const last = await getBackupStatus();
  if (last?.ok && last.trigger === "nightly" && Date.now() - new Date(last.at).getTime() < MIN_GAP_MS) {
    return NextResponse.json({ result: "skipped" });
  }

  const status = await runBackup("nightly", null);
  return NextResponse.json({ result: status.ok ? "ok" : "failed" }, { status: status.ok ? 200 : 500 });
}
