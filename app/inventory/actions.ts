"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { numberOrNull, str } from "@/lib/form-data";
import { QBO_ITEM_TYPES, getSetting } from "@/lib/settings";
import { getConnection } from "@/lib/qbo";
import {
  createItemInQuickBooks,
  pushItemEditsToQuickBooks,
  setItemActiveInQuickBooks,
} from "@/lib/qbo-items";

const ITEM_TYPES: readonly string[] = QBO_ITEM_TYPES.map((t) => t.value);

function itemType(formData: FormData): string | null {
  const type = str(formData, "itemType");
  return type && ITEM_TYPES.includes(type) ? type : null;
}

// Creates an item. With "Send item changes to QuickBooks" on and QuickBooks
// connected, it's created in QuickBooks first and linked to it; if QuickBooks
// refuses, nothing is saved here. Otherwise it's an app-only item.
export async function createInventoryItem(formData: FormData) {
  await requireSession();

  const name = str(formData, "name");
  if (!name) redirect(`/inventory/new?error=${encodeURIComponent("Name is required.")}`);
  const type = itemType(formData) ?? "Inventory";
  const fields = {
    name,
    sku: str(formData, "sku"),
    description: str(formData, "description"),
    unitCost: numberOrNull(formData, "unitCost"),
    unitPrice: numberOrNull(formData, "unitPrice"),
  };
  // Only tracked-stock items have a count; QuickBooks starts a blank one at 0.
  const quantityOnHand =
    type === "Inventory" ? numberOrNull(formData, "quantityOnHand") ?? 0 : null;

  let link: { qboItemId: string; qboRealmId: string; name: string } | null = null;
  if ((await getSetting("qbo.items.pushEdits")) && (await getConnection())) {
    try {
      link = await createItemInQuickBooks({ ...fields, type, quantityOnHand });
    } catch (err) {
      console.error("Creating the item in QuickBooks failed:", err);
      redirect(
        `/inventory/new?error=${encodeURIComponent(`Not created — QuickBooks refused it. ${readable(err)}`)}`,
      );
    }
  }

  await prisma.inventoryItem.create({
    data: {
      ...fields,
      ...(link
        ? {
            name: link.name,
            qboItemId: link.qboItemId,
            qboRealmId: link.qboRealmId,
            qboSyncStatus: "synced" as const,
            qboSyncedAt: new Date(),
          }
        : {}),
      qboItemType: type,
      quantityOnHand,
      depotId: str(formData, "depotId"),
    },
  });

  revalidatePath("/inventory");
  redirect(`/inventory?saved=${link ? "created_qbo" : "created"}`);
}

// QuickBooks errors arrive as "QuickBooks API 400: <reason>"; show the reason.
function readable(err: unknown) {
  return (err instanceof Error ? err.message : String(err)).replace(/^QuickBooks API \d+: /, "");
}

// Row menu → Make inactive / Reactivate. Like QuickBooks (which can't delete
// items), nothing is deleted: inactive items are hidden from quotes and jobs.
// A QuickBooks item is changed in QuickBooks first when sending is on.
export async function setInventoryItemActive(id: string, active: boolean) {
  await requireSession();
  const item = await prisma.inventoryItem.findUnique({ where: { id } });
  if (!item) redirect("/inventory");

  // QuickBooks zeroes the stock of an Inventory item made inactive (it posts
  // an inventory adjustment), and reactivating doesn't bring it back. That's
  // a change to the books, so it has to be done deliberately in QuickBooks.
  if (
    !active &&
    item.qboItemId &&
    item.qboItemType === "Inventory" &&
    (item.quantityOnHand?.toNumber() ?? 0) > 0
  ) {
    redirect(
      `/inventory?error=${encodeURIComponent(
        `${item.name} still has ${item.quantityOnHand} in stock. Making it inactive would make QuickBooks write that stock off. Adjust the quantity to 0 in QuickBooks first, sync, then make it inactive.`,
      )}`,
    );
  }

  let name = item.name;
  if (item.qboItemId && (await getSetting("qbo.items.pushEdits"))) {
    try {
      name = await setItemActiveInQuickBooks(
        { qboItemId: item.qboItemId, qboRealmId: item.qboRealmId },
        active,
      );
    } catch (err) {
      console.error(`Changing QuickBooks item ${item.qboItemId} failed:`, err);
      redirect(
        `/inventory?show=all&error=${encodeURIComponent(`QuickBooks refused it. ${readable(err)}`)}`,
      );
    }
  }

  await prisma.inventoryItem.update({ where: { id }, data: { active, name } });
  revalidatePath("/inventory");
  redirect(`/inventory?saved=${active ? "reactivated" : "deactivated"}${active ? "" : "&show=all"}`);
}

// Saves the item edit page. For an item that came from QuickBooks (and with
// "Send item edits back to QuickBooks" on), QuickBooks is updated first; if
// it refuses, nothing is saved here, so the two never disagree. Type and stock
// of a QuickBooks item are QuickBooks' to change, so they aren't edited here.
export async function updateInventoryItem(id: string, formData: FormData) {
  await requireSession();

  const item = await prisma.inventoryItem.findUnique({ where: { id } });
  if (!item) redirect("/inventory");

  const name = str(formData, "name");
  const back = `/inventory/${id}`;
  if (!name) redirect(`${back}?error=${encodeURIComponent("Name is required.")}`);

  const edits = {
    name,
    sku: str(formData, "sku"),
    description: str(formData, "description"),
    unitCost: numberOrNull(formData, "unitCost"),
    unitPrice: numberOrNull(formData, "unitPrice"),
  };
  const fromQuickBooks = !!item.qboItemId;
  const depotId = str(formData, "depotId");

  let pushed = false;
  if (fromQuickBooks && (await getSetting("qbo.items.pushEdits"))) {
    try {
      await pushItemEditsToQuickBooks(
        { qboItemId: item.qboItemId!, qboRealmId: item.qboRealmId },
        edits,
      );
      pushed = true;
    } catch (err) {
      const reason = readable(err);
      console.error(`Updating QuickBooks item ${item.qboItemId} failed:`, err);
      redirect(
        `${back}?error=${encodeURIComponent(`Not saved — QuickBooks refused the change. ${reason}`)}`,
      );
    }
  }

  const type = itemType(formData);
  await prisma.inventoryItem.update({
    where: { id },
    data: {
      ...edits,
      depotId,
      ...(fromQuickBooks
        ? pushed
          ? { qboSyncedAt: new Date(), qboSyncStatus: "synced" as const }
          : {}
        : {
            qboItemType: type,
            quantityOnHand:
              type === null || type === "Inventory" ? numberOrNull(formData, "quantityOnHand") : null,
          }),
    },
  });

  revalidatePath("/inventory");
  revalidatePath(back);
  // Like Jobber, saving returns to the list.
  redirect(`/inventory?saved=${pushed ? "qbo" : "1"}`);
}
