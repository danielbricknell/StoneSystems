import { NextRequest, NextResponse } from "next/server";
import { keepConnectionAlive } from "@/lib/qbo";

// Called once a day by Vercel Cron (see vercel.json) so the QuickBooks
// connection never lapses from disuse. If CRON_SECRET is set in the hosting
// environment, Vercel sends it as a Bearer token and anything else is refused.
// Without it the route still only refreshes the token (at most once per 20
// hours) and returns nothing sensitive.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await keepConnectionAlive();
    return NextResponse.json({ result });
  } catch (err) {
    console.error("QuickBooks keep-alive failed:", err);
    return NextResponse.json({ result: "failed" }, { status: 500 });
  }
}
