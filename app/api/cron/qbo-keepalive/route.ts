import { NextRequest, NextResponse } from "next/server";
import { keepConnectionAlive } from "@/lib/qbo";
import { syncItemsFromQuickBooks } from "@/lib/qbo-items";
import { getItemSyncSummary } from "@/lib/settings";
import { syncPaymentsFromQuickBooks } from "@/lib/qbo-payments";
import { continueInBackground, dailyCopyDue } from "@/lib/testing/copy"; // TESTING

// Items (and their stock) are also pulled from QuickBooks, at most this often,
// so changes made in QuickBooks show up without anyone pressing Sync.
const ITEM_SYNC_MIN_GAP_MS = 20 * 60 * 60 * 1000;

// Called once a day by Vercel Cron (see vercel.json) so the QuickBooks
// connection never lapses from disuse, and to pull item changes made in
// QuickBooks, and payments made there. If CRON_SECRET is set in the hosting
// environment, Vercel sends it as a Bearer token and anything else is refused.
// Without it the route still only refreshes the token (at most once per 20
// hours) and returns nothing sensitive.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // TESTING: the daily copy of Jobber runs by itself, next to this.
  if (await dailyCopyDue().catch(() => false)) await continueInBackground(request.nextUrl.origin);
  try {
    const result = await keepConnectionAlive();
    let items = "skipped";
    let payments = "skipped";
    if (result !== "not_connected") {
      const last = await getItemSyncSummary();
      if (!last || Date.now() - new Date(last.at).getTime() > ITEM_SYNC_MIN_GAP_MS) {
        items = (await syncItemsFromQuickBooks(null)).ok ? "synced" : "failed";
      }
      // Backup for the webhook: payments made or changed in QuickBooks.
      payments = (await syncPaymentsFromQuickBooks()).ok ? "synced" : "failed";
    }
    return NextResponse.json({ result, items, payments });
  } catch (err) {
    console.error("QuickBooks keep-alive failed:", err);
    return NextResponse.json({ result: "failed" }, { status: 500 });
  }
}
