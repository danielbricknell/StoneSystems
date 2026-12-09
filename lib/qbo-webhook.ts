// Parsing and checking QuickBooks webhook requests (see app/api/qbo/webhook).
import { createHmac, timingSafeEqual } from "node:crypto";

// Transactions that can change an item's stock on hand.
export const STOCK_TRANSACTIONS = new Set([
  "bill",
  "creditmemo",
  "inventoryadjustment",
  "invoice",
  "purchase",
  "refundreceipt",
  "salesreceipt",
  "vendorcredit",
]);

export type Change = { realmId: string; entity: string; id: string };

export function validSignature(body: string, signature: string | null, token: string) {
  if (!signature) return false;
  const expected = createHmac("sha256", token).update(body).digest();
  const given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Intuit sends either its classic format or, for newer apps, CloudEvents.
export function changesIn(payload: unknown): Change[] {
  const changes: Change[] = [];
  if (Array.isArray(payload)) {
    // CloudEvents: { type: "qbo.item.updated.v1", intuitentityid, intuitaccountid }
    for (const event of payload as Record<string, unknown>[]) {
      const entity = String(event.type ?? "").split(".")[1];
      if (entity && event.intuitentityid && event.intuitaccountid) {
        changes.push({
          realmId: String(event.intuitaccountid),
          entity: entity.toLowerCase(),
          id: String(event.intuitentityid),
        });
      }
    }
    return changes;
  }
  const notifications =
    (payload as { eventNotifications?: unknown[] } | null)?.eventNotifications ?? [];
  for (const n of notifications as {
    realmId?: string;
    dataChangeEvent?: { entities?: { name?: string; id?: string }[] };
  }[]) {
    for (const e of n.dataChangeEvent?.entities ?? []) {
      if (n.realmId && e.name && e.id) {
        changes.push({ realmId: n.realmId, entity: e.name.toLowerCase(), id: e.id });
      }
    }
  }
  return changes;
}
