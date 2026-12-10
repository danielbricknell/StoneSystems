import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { applyFieldChanges } from "@/lib/field-sync";

export const dynamic = "force-dynamic";

const MAX_CHANGES = 200;

// Changes made offline on the signed-in person's phone, applied in order.
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { changes?: unknown } | null;
  if (!body || !Array.isArray(body.changes) || body.changes.length > MAX_CHANGES) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const results = await applyFieldChanges(session.userId, body.changes);
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
