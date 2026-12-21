import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getConnection } from "@/lib/qbo";
import { refreshItemsFromQuickBooks, syncItemsFromQuickBooks } from "@/lib/qbo-items";
import { STOCK_TRANSACTIONS, changesIn, validSignature } from "@/lib/qbo-webhook";
import { syncPaymentsFromQuickBooks } from "@/lib/qbo-payments";

// QuickBooks calls this within seconds of a change in the connected company
// (set up under Webhooks in the Intuit developer app). Every request is
// signed with the app's verifier token (env QBO_WEBHOOK_VERIFIER_TOKEN);
// unsigned or wrongly signed requests are refused.
//
// - An Item changed: that item is re-read from QuickBooks.
// - A transaction that moves stock changed (an invoice, bill, inventory
//   adjustment, …): all items are re-synced, since stock on hand may have
//   changed for any item on it.
// - A Payment changed: payments made or changed since the last check are
//   brought in, so invoices paid in QuickBooks show as paid here.
// Our own changes come back here too; re-reading them is harmless.
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const token = process.env.QBO_WEBHOOK_VERIFIER_TOKEN;
  if (!token) {
    console.error("QuickBooks webhook called but QBO_WEBHOOK_VERIFIER_TOKEN isn't set.");
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }
  const body = await request.text();
  if (!validSignature(body, request.headers.get("intuit-signature"), token)) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "bad payload" }, { status: 400 });
  }

  const connection = await getConnection();
  // Only the connected company; anything else is acknowledged and ignored.
  const changes = changesIn(payload).filter((c) => c.realmId === connection?.realmId);
  const itemIds = changes.filter((c) => c.entity === "item").map((c) => c.id);
  const stockMoved = changes.some((c) => STOCK_TRANSACTIONS.has(c.entity));
  const paymentsChanged = changes.some((c) => c.entity === "payment");

  try {
    let items: string | number = 0;
    if (stockMoved) {
      const summary = await syncItemsFromQuickBooks(null);
      if (!summary.ok) throw new Error(summary.message ?? "item sync failed");
      items = "all";
    } else if (itemIds.length > 0) {
      items = await refreshItemsFromQuickBooks(itemIds);
    }
    if (items) revalidatePath("/inventory");
    let payments: string | number = 0;
    if (paymentsChanged) {
      const summary = await syncPaymentsFromQuickBooks();
      if (!summary.ok) throw new Error(summary.message ?? "payment sync failed");
      payments = summary.added + summary.updated + summary.removed;
      revalidatePath("/invoices", "layout");
      revalidatePath("/payments");
    }
    return NextResponse.json({ received: changes.length, items, payments });
  } catch (err) {
    // A 5xx makes QuickBooks retry later.
    console.error("QuickBooks webhook processing failed:", err);
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
