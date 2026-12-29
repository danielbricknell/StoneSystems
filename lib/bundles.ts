// Bundles: QuickBooks "Group" items, i.e. several items sold together (e.g. a
// camera kit). A bundle has no price or stock of its own: like QuickBooks,
// adding one to a quote, job or invoice adds each of its items as its own
// line, and its price and stock come from those items. Server-only.

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { lineAmount } from "./totals";

export const BUNDLE_TYPE = "Group";

const componentsInclude = {
  bundleComponents: { orderBy: { position: "asc" }, include: { component: true } },
} satisfies Prisma.InventoryItemInclude;

type ItemWithComponents = Prisma.InventoryItemGetPayload<{ include: typeof componentsInclude }>;

const num = (value: Prisma.Decimal | null) => (value === null ? null : value.toNumber());
const round2 = (n: number) => Math.round(n * 100) / 100;

export type BundlePart = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number | null;
  unitCost: number | null;
  onHand: number | null;
};

export type BundleSummary = {
  parts: BundlePart[];
  // What one bundle sells for and costs: the sum of its items.
  unitPrice: number;
  unitCost: number;
  // How many whole bundles the tracked stock could make; null when none of
  // its items track stock (e.g. only services).
  available: number | null;
};

export function summarizeBundle(item: ItemWithComponents): BundleSummary {
  const parts: BundlePart[] = item.bundleComponents.map((line) => ({
    id: line.component.id,
    name: line.component.name.replace(/ \(deleted\)$/, ""),
    quantity: line.quantity.toNumber(),
    unitPrice: num(line.component.unitPrice),
    unitCost: num(line.component.unitCost),
    onHand: num(line.component.quantityOnHand),
  }));
  const tracked = parts.filter((part) => part.onHand !== null && part.quantity > 0);
  return {
    parts,
    unitPrice: round2(parts.reduce((sum, part) => sum + (part.unitPrice ?? 0) * part.quantity, 0)),
    unitCost: round2(parts.reduce((sum, part) => sum + (part.unitCost ?? 0) * part.quantity, 0)),
    available:
      tracked.length === 0
        ? null
        : Math.max(0, Math.min(...tracked.map((part) => Math.floor(part.onHand! / part.quantity)))),
  };
}

export type CatalogOption = {
  id: string;
  name: string;
  unitPrice: number | null;
  unitCost?: number | null; // left out for people who may not see costs
  quantityOnHand: number | null;
  // For a bundle: the lines it adds.
  bundle?: { name: string; quantity: number }[];
};

/** The "From catalog" choices on quotes, jobs and invoices. */
export async function catalogOptions({ withCost }: { withCost: boolean }): Promise<CatalogOption[]> {
  const items = await prisma.inventoryItem.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    include: componentsInclude,
  });
  return items
    .filter((item) => item.qboItemType !== BUNDLE_TYPE || item.bundleComponents.length > 0)
    .map((item) => {
      if (item.qboItemType === BUNDLE_TYPE) {
        const summary = summarizeBundle(item);
        return {
          id: item.id,
          name: item.name,
          unitPrice: summary.unitPrice,
          ...(withCost ? { unitCost: summary.unitCost } : {}),
          quantityOnHand: summary.available,
          bundle: summary.parts.map((part) => ({ name: part.name, quantity: part.quantity })),
        };
      }
      return {
        id: item.id,
        name: item.name,
        unitPrice: num(item.unitPrice),
        ...(withCost ? { unitCost: num(item.unitCost) } : {}),
        quantityOnHand: num(item.quantityOnHand),
      };
    });
}

/** A bundle with its items, or null if the id isn't a bundle. */
export async function findBundle(id: string) {
  const item = await prisma.inventoryItem
    .findUnique({ where: { id }, include: componentsInclude })
    .catch(() => null);
  return item && item.qboItemType === BUNDLE_TYPE ? item : null;
}

export type NewLine = {
  inventoryItemId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  taxable: boolean;
  unitCost?: Prisma.Decimal | number | null;
};

/** The lines a bundle adds: each item times the number of bundles. */
export function bundleLines(bundle: ItemWithComponents, bundles: number, taxable: boolean): NewLine[] {
  return summarizeBundle(bundle).parts.map((part) => {
    const quantity = round2(part.quantity * bundles);
    const unitPrice = part.unitPrice ?? 0;
    return {
      inventoryItemId: part.id,
      description: part.name,
      quantity,
      unitPrice,
      lineTotal: lineAmount(quantity, unitPrice),
      taxable,
      unitCost: part.unitCost,
    };
  });
}

export { componentsInclude as bundleInclude };
