import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { has } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { buildWorkPack } from "@/lib/work-pack";

export const dynamic = "force-dynamic";

// The signed-in person's own visits for My Visits. `keepOffline` says
// whether the device may keep a copy (Settings → Offline Working); when it's
// off the phone deletes any copy it has and only shows the visits live.
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const settings = await getSetting("offline.fieldWork");
  const pack = await buildWorkPack(session, settings);
  return NextResponse.json(
    // Without My Visits nothing is kept on the phone; the timer bar still uses this.
    { ...pack, keepOffline: settings.enabled && (await has(session.userId, "visits")) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
