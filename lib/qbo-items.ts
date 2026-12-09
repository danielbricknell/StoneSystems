// Pulls Products & Services (Items) from the connected QuickBooks company
// into inventory_items. Server-only.
//
// Data-safety rules (see CLAUDE.md "Never lose business data"):
// - A sync never deletes anything. Items that disappear from QuickBooks, are
//   made inactive there, or whose type is no longer imported are marked
//   inactive locally (hidden from pick lists, still linked from old quotes).
// - Disconnecting QuickBooks doesn't touch inventory at all.
// - Items added by hand (no QuickBooks id) are never touched.
// - If inventory already holds items from a different QuickBooks company,
//   the sync stops instead of mixing two companies' products.

import { prisma } from "./prisma";
import { getConnection, qboFetch } from "./qbo";
import { getSetting, saveItemSyncSummary, type ItemSyncSummary } from "./settings";

// QuickBooks caps a query page at 1000 rows.
const PAGE_SIZE = 1000;

type QboItem = {
  Id: string;
  Name: string;
  Sku?: string;
  Description?: string;
  Type: string;
  SyncToken?: string;
  Active?: boolean;
  UnitPrice?: number;
  PurchaseCost?: number;
  QtyOnHand?: number;
};

type QueryResponse = { QueryResponse?: { Item?: QboItem[] } };

async function fetchAllItems(types: string[]): Promise<QboItem[]> {
  const typeList = types.map((t) => `'${t}'`).join(", ");
  const items: QboItem[] = [];
  for (let start = 1; ; start += PAGE_SIZE) {
    // Active IN (true, false) also returns inactive items, so they can be
    // marked inactive locally instead of silently going stale.
    const query = `SELECT * FROM Item WHERE Type IN (${typeList}) AND Active IN (true, false) STARTPOSITION ${start} MAXRESULTS ${PAGE_SIZE}`;
    const data = await qboFetch<QueryResponse>(`/query?query=${encodeURIComponent(query)}`);
    const page = data.QueryResponse?.Item ?? [];
    items.push(...page);
    if (page.length < PAGE_SIZE) return items;
  }
}

function decimalOrNull(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function syncItemsFromQuickBooks(userId: string | null): Promise<ItemSyncSummary> {
  const summary: ItemSyncSummary = {
    at: new Date().toISOString(),
    ok: false,
    created: 0,
    updated: 0,
    deactivated: 0,
    skipped: 0,
  };

  try {
    const connection = await getConnection();
    if (!connection) throw new Error("QuickBooks is not connected.");
    const realmId = connection.realmId;
    summary.companyName = connection.companyName;

    const otherCompany = await prisma.inventoryItem.count({
      where: { qboRealmId: { not: null }, NOT: { qboRealmId: realmId } },
    });
    if (otherCompany > 0) {
      throw new Error(
        `Inventory already has ${otherCompany} item(s) from a different QuickBooks company. ` +
          "Nothing was changed. To switch companies, delete all inventory in Settings → Danger zone first.",
      );
    }

    const types = await getSetting("qbo.items.importTypes");
    if (types.length === 0) {
      throw new Error("No item types are selected to import. Choose at least one in the settings above.");
    }

    const remote = await fetchAllItems(types);
    const seen = new Set<string>();
    const now = new Date();

    for (const item of remote) {
      seen.add(item.Id);
      const data = {
        name: item.Name,
        sku: item.Sku || null,
        description: item.Description || null,
        unitPrice: decimalOrNull(item.UnitPrice),
        unitCost: decimalOrNull(item.PurchaseCost),
        // Only Inventory items have a stock count in QuickBooks.
        quantityOnHand: item.Type === "Inventory" ? decimalOrNull(item.QtyOnHand) : null,
        qboItemType: item.Type,
        active: item.Active !== false,
        qboSyncStatus: "synced" as const,
        qboSyncedAt: now,
      };
      try {
        const existing = await prisma.inventoryItem.findUnique({
          where: { qboRealmId_qboItemId: { qboRealmId: realmId, qboItemId: item.Id } },
          select: { id: true },
        });
        if (existing) {
          await prisma.inventoryItem.update({ where: { id: existing.id }, data });
          summary.updated++;
        } else {
          await prisma.inventoryItem.create({
            data: { ...data, qboRealmId: realmId, qboItemId: item.Id },
          });
          summary.created++;
        }
      } catch (err) {
        summary.skipped++;
        console.error(`QuickBooks item ${item.Id} (${item.Name}) failed to sync:`, err);
      }
    }

    // Items from this company that QuickBooks no longer returns (deleted
    // there, or their type is no longer imported): hide, never delete.
    const gone = await prisma.inventoryItem.findMany({
      where: { qboRealmId: realmId, active: true, qboItemId: { notIn: Array.from(seen) } },
      select: { id: true },
    });
    if (gone.length > 0) {
      await prisma.inventoryItem.updateMany({
        where: { id: { in: gone.map((g) => g.id) } },
        data: { active: false, qboSyncedAt: now },
      });
      summary.deactivated = gone.length;
    }

    summary.ok = summary.skipped === 0;
    if (summary.skipped > 0) {
      summary.message = `${summary.skipped} item(s) couldn't be saved; the rest synced.`;
    }
  } catch (err) {
    summary.ok = false;
    summary.message = err instanceof Error ? err.message : String(err);
    console.error("QuickBooks item sync failed:", err);
  }

  await saveItemSyncSummary(summary, userId);
  return summary;
}

// ---- App → QuickBooks -------------------------------------------------------

export type ItemEdits = {
  name: string;
  sku: string | null;
  description: string | null;
  unitCost: number | null;
  unitPrice: number | null;
};

// Sends an edited item's fields to QuickBooks (a sparse update, so fields the
// app doesn't manage, like accounts and stock, are left alone). Throws with a
// readable message if QuickBooks refuses; the caller then keeps the local
// item unchanged so the two never drift apart.
export async function pushItemEditsToQuickBooks(
  item: { qboItemId: string; qboRealmId: string | null },
  edits: ItemEdits,
) {
  const connection = await getConnection();
  if (!connection) {
    throw new Error("QuickBooks isn't connected, so this item can't be updated there.");
  }
  if (item.qboRealmId && item.qboRealmId !== connection.realmId) {
    throw new Error("This item belongs to a different QuickBooks company than the one connected.");
  }

  const current = await qboFetch<{ Item?: QboItem }>(`/item/${encodeURIComponent(item.qboItemId)}`);
  if (!current.Item?.SyncToken) throw new Error("QuickBooks didn't return this item.");

  await qboFetch("/item", {
    method: "POST",
    body: {
      sparse: true,
      Id: item.qboItemId,
      SyncToken: current.Item.SyncToken,
      Name: edits.name,
      Sku: edits.sku ?? "",
      Description: edits.description ?? "",
      ...(edits.unitPrice !== null ? { UnitPrice: edits.unitPrice } : {}),
      ...(edits.unitCost !== null ? { PurchaseCost: edits.unitCost } : {}),
    },
  });
}
