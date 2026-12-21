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
import { businessDateString } from "./time";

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
  // Bundles ("Group" items): the items in one bundle and how many of each.
  ItemGroupDetail?: { ItemGroupLine?: { ItemRef?: { value?: string }; Qty?: number }[] };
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

// The local copy of a QuickBooks item's fields.
function localFields(item: QboItem, now: Date) {
  return {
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
}

// Brings single items up to date from QuickBooks, e.g. when QuickBooks says
// they changed (webhook). New items of an imported type are added; an item
// QuickBooks reports deleted is hidden, never deleted. Returns how many
// items were saved.
// Copies each bundle's list of items from QuickBooks. Runs after the items
// themselves are saved, so the items a bundle points to exist locally. An
// item whose type isn't imported is left out of the bundle (and logged).
async function saveBundleComponents(realmId: string, groups: QboItem[]) {
  for (const group of groups) {
    const bundle = await prisma.inventoryItem.findUnique({
      where: { qboRealmId_qboItemId: { qboRealmId: realmId, qboItemId: group.Id } },
      select: { id: true },
    });
    if (!bundle) continue;
    const lines = (group.ItemGroupDetail?.ItemGroupLine ?? []).filter((line) => line.ItemRef?.value);
    const parts = await prisma.inventoryItem.findMany({
      where: { qboRealmId: realmId, qboItemId: { in: lines.map((line) => line.ItemRef!.value!) } },
      select: { id: true, qboItemId: true },
    });
    const localId = new Map(parts.map((part) => [part.qboItemId, part.id]));
    const rows = lines.flatMap((line, position) => {
      const componentId = localId.get(line.ItemRef!.value!);
      if (!componentId) {
        console.error(`Bundle ${group.Name}: item ${line.ItemRef!.value} isn't imported, so it's left out.`);
        return [];
      }
      return [{ bundleId: bundle.id, componentId, quantity: line.Qty ?? 1, position }];
    });
    await prisma.$transaction([
      prisma.bundleComponent.deleteMany({ where: { bundleId: bundle.id } }),
      prisma.bundleComponent.createMany({ data: rows }),
    ]);
  }
}

export async function refreshItemsFromQuickBooks(qboItemIds: string[]): Promise<number> {
  const connection = await getConnection();
  if (!connection) return 0;
  const realmId = connection.realmId;
  const types = await getSetting("qbo.items.importTypes");
  let saved = 0;
  const groups: QboItem[] = [];

  for (const qboItemId of Array.from(new Set(qboItemIds))) {
    const key = { qboRealmId_qboItemId: { qboRealmId: realmId, qboItemId } };
    const existing = await prisma.inventoryItem.findUnique({ where: key, select: { id: true } });
    const data = await qboFetch<{ Item?: QboItem }>(`/item/${encodeURIComponent(qboItemId)}`).catch(
      (err) => {
        // A deleted item can no longer be read; hide the local copy.
        console.error(`Reading QuickBooks item ${qboItemId} failed:`, err);
        return null;
      },
    );
    const item = data?.Item;
    const now = new Date();
    if (!item) {
      if (existing) {
        await prisma.inventoryItem.update({
          where: { id: existing.id },
          data: { active: false, qboSyncedAt: now },
        });
        saved++;
      }
      continue;
    }
    const fields = localFields(item, now);
    if (item.Type === "Group" && (types as readonly string[]).includes(item.Type)) groups.push(item);
    if (existing) {
      // A type no longer imported is hidden, like in a full sync.
      await prisma.inventoryItem.update({
        where: { id: existing.id },
        data: (types as readonly string[]).includes(item.Type) ? fields : { active: false, qboSyncedAt: now },
      });
      saved++;
    } else if ((types as readonly string[]).includes(item.Type)) {
      await prisma.inventoryItem.create({
        data: { ...fields, qboRealmId: realmId, qboItemId: item.Id },
      });
      saved++;
    }
  }
  await saveBundleComponents(realmId, groups);
  return saved;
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
      const data = localFields(item, now);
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

    await saveBundleComponents(
      realmId,
      remote.filter((item) => item.Type === "Group"),
    );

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

type AccountRef = { value: string; name?: string };
type QboItemFull = QboItem & {
  IncomeAccountRef?: AccountRef;
  ExpenseAccountRef?: AccountRef;
  AssetAccountRef?: AccountRef;
};

// The connected company, checked against the company an item came from.
async function connectionFor(item: { qboRealmId: string | null }) {
  const connection = await getConnection();
  if (!connection) throw new Error("QuickBooks isn't connected.");
  if (item.qboRealmId && item.qboRealmId !== connection.realmId) {
    throw new Error("This item belongs to a different QuickBooks company than the one connected.");
  }
  return connection;
}

async function fetchItem(qboItemId: string): Promise<QboItemFull> {
  const data = await qboFetch<{ Item?: QboItemFull }>(`/item/${encodeURIComponent(qboItemId)}`);
  if (!data.Item?.SyncToken) throw new Error("QuickBooks didn't return this item.");
  return data.Item;
}

// A stock change made in the app, as the quantity before and after the edit.
// It's sent to QuickBooks as the difference, so stock QuickBooks moved in the
// meantime (e.g. an invoice it recorded since the last sync) isn't lost.
export type StockChange = { from: number; to: number; changedBy: string };

// Sends an edited item's fields to QuickBooks (a sparse update, so fields the
// app doesn't manage, like accounts, are left alone). Throws with a readable
// message if QuickBooks refuses; the caller then keeps the local item
// unchanged so the two never drift apart. Returns QuickBooks' stock on hand
// afterwards (null if it doesn't track stock for the item).
export async function pushItemEditsToQuickBooks(
  item: { qboItemId: string; qboRealmId: string | null },
  edits: ItemEdits,
  stock?: StockChange,
): Promise<number | null> {
  await connectionFor(item);
  const current = await fetchItem(item.qboItemId);
  const tracksStock = current.Type === "Inventory";
  const qboQty = current.QtyOnHand ?? 0;
  const newQty =
    tracksStock && stock && stock.to !== stock.from ? qboQty + (stock.to - stock.from) : null;
  if (newQty !== null && newQty < 0) {
    throw new Error(
      `QuickBooks now has ${qboQty} in stock, so taking off ${stock!.from - stock!.to} would go below 0. Sync items, then try again.`,
    );
  }
  const saved = await qboFetch<{ Item?: QboItem }>("/item", {
    method: "POST",
    body: {
      sparse: true,
      Id: item.qboItemId,
      SyncToken: current.SyncToken,
      Name: edits.name,
      Sku: edits.sku ?? "",
      // QuickBooks ignores an empty Description (it keeps the old one) but
      // clears it when sent a single space. An empty Sku does clear.
      Description: edits.description ?? " ",
      ...(edits.unitPrice !== null ? { UnitPrice: edits.unitPrice } : {}),
      ...(edits.unitCost !== null ? { PurchaseCost: edits.unitCost } : {}),
    },
  });
  if (!tracksStock) return null;
  if (newQty === null) return saved.Item?.QtyOnHand ?? qboQty;

  // QuickBooks ignores QtyOnHand on an item update; stock is changed with an
  // inventory quantity adjustment, like "Adjust quantity" in QuickBooks.
  await qboFetch("/inventoryadjustment", {
    method: "POST",
    body: {
      TxnDate: businessDateString(),
      AdjustAccountRef: { value: await adjustmentAccountFor(current) },
      // Shown as the adjustment's memo in QuickBooks.
      PrivateNote: `Stock changed in Stone Systems by ${stock!.changedBy}: ${qboQty} → ${newQty}`,
      Line: [
        {
          DetailType: "ItemAdjustmentLineDetail",
          ItemAdjustmentLineDetail: {
            ItemRef: { value: item.qboItemId },
            QtyDiff: newQty - qboQty,
          },
        },
      ],
    },
  });
  const after = await fetchItem(item.qboItemId);
  return after.QtyOnHand ?? newQty;
}

// The account stock changes are posted to: the one chosen in Settings, else
// QuickBooks' "Inventory Shrinkage" account, else the item's cost account.
async function adjustmentAccountFor(item: QboItemFull): Promise<string> {
  const chosen = (await getSetting("qbo.items.accounts")).adjustment;
  if (chosen) return chosen;
  const query = "SELECT * FROM Account WHERE Name = 'Inventory Shrinkage' AND Active = true";
  const data = await qboFetch<{ QueryResponse?: { Account?: QboAccount[] } }>(
    `/query?query=${encodeURIComponent(query)}`,
  );
  const shrinkage = data.QueryResponse?.Account?.[0]?.Id;
  const fallback = shrinkage ?? item.ExpenseAccountRef?.value;
  if (!fallback) {
    throw new Error(
      "Choose the account for stock changes in Settings → QuickBooks Online Integration.",
    );
  }
  return fallback;
}

// QuickBooks can't delete items, only make them inactive. It renames an
// inactive item "Name (deleted)", so reactivating also restores the name.
// That's a second update: when the name is sent together with Active=true,
// QuickBooks mangles names containing parentheses (e.g. "Pump (copy)" came
// back as "Pump-1"). Returns the name QuickBooks now has.
export async function setItemActiveInQuickBooks(
  item: { qboItemId: string; qboRealmId: string | null },
  active: boolean,
): Promise<string> {
  await connectionFor(item);
  const current = await fetchItem(item.qboItemId);
  const toggled = await qboFetch<{ Item?: QboItem }>("/item", {
    method: "POST",
    body: { sparse: true, Id: item.qboItemId, SyncToken: current.SyncToken, Active: active },
  });
  const name = toggled.Item?.Name ?? current.Name;
  const wanted = name.replace(/ \(deleted\)$/, "");
  if (!active || wanted === name || !toggled.Item?.SyncToken) return name;

  const renamed = await qboFetch<{ Item?: QboItem }>("/item", {
    method: "POST",
    body: { sparse: true, Id: item.qboItemId, SyncToken: toggled.Item.SyncToken, Name: wanted },
  });
  return renamed.Item?.Name ?? wanted;
}

// ---- Accounts for new items --------------------------------------------------

export type QboAccount = {
  Id: string;
  Name: string;
  // "Parent:Child" for sub-accounts, so same-named ones can be told apart.
  FullyQualifiedName?: string;
  AccountType: string;
  AccountSubType?: string;
};

export async function listAccounts(): Promise<QboAccount[]> {
  const query = "SELECT * FROM Account WHERE Active = true MAXRESULTS 1000";
  const data = await qboFetch<{ QueryResponse?: { Account?: QboAccount[] } }>(
    `/query?query=${encodeURIComponent(query)}`,
  );
  const label = (a: QboAccount) => a.FullyQualifiedName ?? a.Name;
  return (data.QueryResponse?.Account ?? []).sort((a, b) => label(a).localeCompare(label(b)));
}

// Accounts for a new item of `type`: the ones chosen in Settings, else the
// ones an existing QuickBooks item of the same type uses.
async function accountRefsFor(type: string) {
  const chosen = await getSetting("qbo.items.accounts");
  let income = chosen.income;
  let expense = chosen.expense;
  let asset = chosen.asset;
  const needsAsset = type === "Inventory";

  if (!income || (needsAsset && (!expense || !asset))) {
    const query = `SELECT * FROM Item WHERE Type = '${type}' MAXRESULTS 20`;
    const data = await qboFetch<{ QueryResponse?: { Item?: QboItemFull[] } }>(
      `/query?query=${encodeURIComponent(query)}`,
    );
    const example = (data.QueryResponse?.Item ?? []).find((i) => i.IncomeAccountRef?.value);
    income ??= example?.IncomeAccountRef?.value ?? null;
    expense ??= example?.ExpenseAccountRef?.value ?? null;
    asset ??= example?.AssetAccountRef?.value ?? null;
  }

  if (!income || (needsAsset && (!expense || !asset))) {
    throw new Error(
      "Choose the QuickBooks accounts for new items in Settings → QuickBooks Online Integration.",
    );
  }
  return {
    IncomeAccountRef: { value: income },
    ...(expense ? { ExpenseAccountRef: { value: expense } } : {}),
    ...(needsAsset ? { AssetAccountRef: { value: asset! } } : {}),
  };
}

export type NewItem = ItemEdits & { type: string; quantityOnHand: number | null };

// Creates the item in QuickBooks and returns its id and the company it's in.
export async function createItemInQuickBooks(item: NewItem) {
  const connection = await getConnection();
  if (!connection) throw new Error("QuickBooks isn't connected.");
  const inventory = item.type === "Inventory";
  const data = await qboFetch<{ Item?: QboItem }>("/item", {
    method: "POST",
    body: {
      Name: item.name,
      Type: item.type,
      ...(item.sku ? { Sku: item.sku } : {}),
      ...(item.description ? { Description: item.description } : {}),
      ...(item.unitPrice !== null ? { UnitPrice: item.unitPrice } : {}),
      ...(item.unitCost !== null ? { PurchaseCost: item.unitCost } : {}),
      ...(await accountRefsFor(item.type)),
      ...(inventory
        ? {
            TrackQtyOnHand: true,
            QtyOnHand: item.quantityOnHand ?? 0,
            InvStartDate: businessDateString(),
          }
        : {}),
    },
  });
  if (!data.Item?.Id) throw new Error("QuickBooks didn't return the new item.");
  return { qboItemId: data.Item.Id, qboRealmId: connection.realmId, name: data.Item.Name };
}
