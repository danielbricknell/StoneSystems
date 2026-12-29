import { prisma } from "./prisma";
import { numberOrNull, str } from "./form-data";
import { lineAmount } from "./totals";
import { bundleLines, findBundle } from "./bundles";

// The price or cost of one keeps 4 decimals.
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Reads the line item form; the total is always worked out here. */
export function lineItemData(formData: FormData) {
  const description = str(formData, "description");
  const quantity = Number(str(formData, "quantity") ?? NaN);
  const unitPrice = round4(Number(str(formData, "unitPrice") ?? NaN));
  if (!description || !Number.isFinite(quantity) || !Number.isFinite(unitPrice)) {
    throw new Error("Description, quantity, and unit price are required");
  }
  return {
    description,
    quantity,
    unitPrice,
    lineTotal: lineAmount(quantity, unitPrice),
    taxable: formData.get("taxable") === "on",
  };
}

/** The unit cost, only when the form had it (people who may not see costs don't get the field). */
export function lineItemCost(formData: FormData) {
  return formData.has("unitCost") ? { unitCost: numberOrNull(formData, "unitCost") } : {};
}

/** On a quote: whether the customer can leave the line out, and whether it's in now. */
export function lineItemOption(formData: FormData) {
  const optional = formData.get("optional") === "on";
  return { optional, selected: !optional || formData.get("selected") === "on" };
}

/** A new quote or job line, with the catalog item's cost unless one was typed. */
export async function newLineItemData(formData: FormData) {
  const inventoryItemId = str(formData, "inventoryItemId");
  const typed = lineItemCost(formData);
  if (typed.unitCost == null && inventoryItemId) {
    const item = await prisma.inventoryItem.findUnique({ where: { id: inventoryItemId }, select: { unitCost: true } });
    return { inventoryItemId, ...lineItemData(formData), unitCost: item?.unitCost ?? null };
  }
  return { inventoryItemId, ...lineItemData(formData), ...typed };
}

/**
 * The lines a "+ Add Line Item" adds. A bundle picked from the catalog adds
 * each of its items as its own line (as QuickBooks does), times the quantity
 * typed; anything else adds one line.
 */
export async function newLineItemsData(formData: FormData) {
  const inventoryItemId = str(formData, "inventoryItemId");
  const bundle = inventoryItemId ? await findBundle(inventoryItemId) : null;
  if (bundle) {
    const bundles = Number(str(formData, "quantity") ?? NaN);
    if (!Number.isFinite(bundles) || bundles <= 0) throw new Error("Quantity is required");
    // Lines are listed oldest first; a millisecond apart keeps the bundle's order.
    const start = Date.now();
    return bundleLines(bundle, bundles, formData.get("taxable") === "on").map((line, i) => ({
      ...line,
      createdAt: new Date(start + i),
    }));
  }
  return [await newLineItemData(formData)];
}
