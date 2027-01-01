"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { numberOrNull, str } from "@/lib/form-data";
import { QBO_ITEM_TYPES } from "@/lib/settings";
import { getConnection } from "@/lib/qbo";
import {
  createItemInQuickBooks,
  pushItemEditsToQuickBooks,
  setItemActiveInQuickBooks,
} from "@/lib/qbo-items";
import { getAccess, has, requireAccess, requireOn } from "@/lib/permissions";
import { isOn } from "@/lib/permission-rules";

// Bundles ("Group") are made in QuickBooks only, so they can't be chosen here.
const ITEM_TYPES: readonly string[] = QBO_ITEM_TYPES.map((t) => t.value).filter((t) => t !== "Group");

function itemType(formData: FormData): string | null {
  const type = str(formData, "itemType");
  return type && ITEM_TYPES.includes(type) ? type : null;
}

// Creates an item. With QuickBooks connected, it's created in QuickBooks
// first and linked to it; if QuickBooks refuses, nothing is saved here.
// Without a connection it's an app-only item.
export async function createInventoryItem(formData: FormData) {
  const session = await requireOn("products");
  const canCount = await has(session.userId, "stock");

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
    type === "Inventory" ? (canCount ? numberOrNull(formData, "quantityOnHand") : null) ?? 0 : null;

  let link: { qboItemId: string; qboRealmId: string; name: string } | null = null;
  if (await getConnection()) {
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

// QuickBooks renames inactive items "Name (deleted)".
function displayName(name: string) {
  return name.replace(/ \(deleted\)$/, "");
}

// QuickBooks errors arrive as "QuickBooks API 400: <reason>"; show the reason.
function readable(err: unknown) {
  return (err instanceof Error ? err.message : String(err)).replace(/^QuickBooks API \d+: /, "");
}

// Row menu → Make inactive / Reactivate. Like QuickBooks (which can't delete
// items), nothing is deleted: inactive items are hidden from quotes and jobs.
// A QuickBooks item is changed in QuickBooks first.
export async function setInventoryItemActive(id: string, active: boolean) {
  await requireOn("products");
  const item = await prisma.inventoryItem.findUnique({ where: { id } });
  if (!item) redirect("/inventory");

  // An item with stock can't be made inactive: the stock would vanish from
  // view (and QuickBooks writes it off). Set the quantity to 0 first, here or
  // in QuickBooks.
  const stock = item.quantityOnHand?.toNumber() ?? 0;
  if (!active && stock > 0) {
    redirect(
      `/inventory?error=${encodeURIComponent(
        `${displayName(item.name)} still has ${stock} in stock. Set its quantity to 0 first, then make it inactive.`,
      )}`,
    );
  }

  let name = item.name;
  if (item.qboItemId) {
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

// Saves the item edit page. For an item from QuickBooks, QuickBooks is
// updated first (including a stock change, sent as the difference); if it
// refuses, nothing is saved here, so the two never disagree. The type of a
// QuickBooks item is QuickBooks' to change.
export async function updateInventoryItem(id: string, formData: FormData) {
  const session = await requireAccess((a) => isOn(a, "products") || isOn(a, "stock"));
  const access = await getAccess(session.userId);
  const canEditItem = isOn(access, "products");
  const canCount = isOn(access, "stock");

  const item = await prisma.inventoryItem.findUnique({ where: { id } });
  if (!item) redirect("/inventory");
  if (item.qboItemType === "Group") {
    redirect(`/inventory/${id}?error=${encodeURIComponent("Bundles are changed in QuickBooks, then synced.")}`);
  }

  // Someone who may only change one of the two leaves the other as it is.
  const name = canEditItem ? str(formData, "name") : item.name;
  const back = `/inventory/${id}`;
  if (!name) redirect(`${back}?error=${encodeURIComponent("Name is required.")}`);

  const edits = canEditItem
    ? {
        name,
        sku: str(formData, "sku"),
        description: str(formData, "description"),
        unitCost: numberOrNull(formData, "unitCost"),
        unitPrice: numberOrNull(formData, "unitPrice"),
      }
    : {
        name,
        sku: item.sku,
        description: item.description,
        unitCost: item.unitCost?.toNumber() ?? null,
        unitPrice: item.unitPrice?.toNumber() ?? null,
      };
  const depotId = canEditItem ? str(formData, "depotId") : item.depotId;
  const type = item.qboItemId || !canEditItem ? item.qboItemType : itemType(formData);
  const tracksStock = type === null || type === "Inventory";
  const enteredQty = !tracksStock ? null : canCount ? numberOrNull(formData, "quantityOnHand") : (item.quantityOnHand?.toNumber() ?? null);

  if (enteredQty !== null && enteredQty < 0) {
    redirect(`${back}?error=${encodeURIComponent("Quantity on hand can't be below 0.")}`);
  }

  let quantityOnHand = enteredQty;
  let pushed = false;
  if (item.qboItemId) {
    const from = item.quantityOnHand?.toNumber() ?? 0;
    try {
      const qty = await pushItemEditsToQuickBooks(
        { qboItemId: item.qboItemId, qboRealmId: item.qboRealmId },
        edits,
        tracksStock && canCount ? { from, to: enteredQty ?? 0, changedBy: session.fullName } : undefined,
      );
      quantityOnHand = qty;
      pushed = true;
    } catch (err) {
      const reason = readable(err);
      console.error(`Updating QuickBooks item ${item.qboItemId} failed:`, err);
      redirect(
        `${back}?error=${encodeURIComponent(`Not saved — QuickBooks refused the change. ${reason}`)}`,
      );
    }
  }

  await prisma.inventoryItem.update({
    where: { id },
    data: {
      ...edits,
      depotId,
      quantityOnHand,
      ...(item.qboItemId
        ? { qboSyncedAt: new Date(), qboSyncStatus: "synced" as const }
        : { qboItemType: type }),
    },
  });

  revalidatePath("/inventory");
  revalidatePath(back);
  // Like Jobber, saving returns to the list.
  redirect(`/inventory?saved=${pushed ? "qbo" : "1"}`);
}
