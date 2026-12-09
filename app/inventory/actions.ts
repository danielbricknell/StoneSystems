"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { numberOrNull, str } from "@/lib/form-data";
import { QBO_ITEM_TYPES, getSetting } from "@/lib/settings";
import { pushItemEditsToQuickBooks } from "@/lib/qbo-items";

const ITEM_TYPES: readonly string[] = QBO_ITEM_TYPES.map((t) => t.value);

function itemType(formData: FormData): string | null {
  const type = str(formData, "itemType");
  return type && ITEM_TYPES.includes(type) ? type : null;
}

export async function createInventoryItem(formData: FormData) {
  await requireSession();

  const name = str(formData, "name");
  if (!name) throw new Error("Item name is required");
  const type = itemType(formData);

  await prisma.inventoryItem.create({
    data: {
      name,
      sku: str(formData, "sku"),
      description: str(formData, "description"),
      qboItemType: type,
      unitCost: numberOrNull(formData, "unitCost") ?? undefined,
      unitPrice: numberOrNull(formData, "unitPrice") ?? undefined,
      // Only tracked-stock items have a count.
      quantityOnHand:
        type === null || type === "Inventory"
          ? numberOrNull(formData, "quantityOnHand") ?? undefined
          : undefined,
      depotId: str(formData, "depotId"),
    },
  });

  revalidatePath("/inventory");
  redirect("/inventory");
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
      const reason = (err instanceof Error ? err.message : String(err)).replace(
        /^QuickBooks API \d+: /,
        "",
      );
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
