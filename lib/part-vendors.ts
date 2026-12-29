// The vendors that sell each part, which one is the default, and what they
// charge. Server-only. Every change goes through here, whether it's made on
// the part's page or the vendor's.
//
// Vendor prices are only a record: they never change the part's unit cost or
// anything in QuickBooks.

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

const MAX_PRICE = 9_999_999_999; // what the price column can hold

/** A typed price: "42.50" or "$1,234.50". Blank is null (no price). */
export function readPrice(text: string | null): number | null | "invalid" {
  const typed = text?.trim() ?? "";
  if (!typed) return null;
  if (!/^\$?\s*(\d+|\d{1,3}(,\d{3})+)(\.\d*)?$/.test(typed)) return "invalid";
  const price = Math.round(Number(typed.replace(/[$,\s]/g, "")) * 100) / 100;
  return price <= MAX_PRICE ? price : "invalid";
}

/** The address to open for a typed website, or null if it isn't one. */
export function websiteHref(website: string | null): string | null {
  const typed = website?.trim() ?? "";
  if (!typed || /\s/.test(typed)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
    return url.hostname.includes(".") && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

type LinkState = { id: string; isDefault: boolean; active: boolean; createdAt: Date };

/** Which vendor is the part's default once `removedId` is taken off. */
export function defaultAfterRemoving(links: LinkState[], removedId: string): string | null {
  const left = links
    .filter((link) => link.active && link.id !== removedId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return (left.find((link) => link.isDefault) ?? left[0])?.id ?? null;
}

/** Prices newest first; the first is the current one. */
export const NEWEST_FIRST = [{ setAt: "desc" }, { id: "desc" }] satisfies Prisma.VendorPriceOrderByWithRelationInput[];

// One change at a time per part, so two people can't both make a default or
// record the same price twice.
async function lockPart(tx: Prisma.TransactionClient, itemId: string) {
  await tx.$queryRaw`SELECT id FROM inventory_items WHERE id = ${itemId}::uuid FOR UPDATE`;
}

async function setDefault(tx: Prisma.TransactionClient, itemId: string, linkId: string | null) {
  await tx.partVendor.updateMany({
    where: { inventoryItemId: itemId, isDefault: true, ...(linkId ? { id: { not: linkId } } : {}) },
    data: { isDefault: false },
  });
  if (linkId) await tx.partVendor.update({ where: { id: linkId }, data: { isDefault: true } });
}

/**
 * Puts a vendor on a part, or changes it. `price` undefined leaves the price
 * as it is; null clears it. A price is only recorded when it changes. The
 * part's first vendor becomes its default.
 */
export async function savePartVendor(change: {
  itemId: string;
  vendorId: string;
  price: number | null | undefined;
  makeDefault: boolean;
  userId: string;
}) {
  const { itemId, vendorId, price, makeDefault, userId } = change;
  await prisma.$transaction(async (tx) => {
    await lockPart(tx, itemId);
    const link = await tx.partVendor.upsert({
      where: { inventoryItemId_vendorId: { inventoryItemId: itemId, vendorId } },
      create: { inventoryItemId: itemId, vendorId },
      update: { active: true },
      include: { prices: { orderBy: NEWEST_FIRST, take: 1 } },
    });
    const current = link.prices[0]?.price?.toNumber() ?? null;
    if (price !== undefined && price !== current) {
      await tx.vendorPrice.create({ data: { partVendorId: link.id, price, setById: userId } });
    }
    const hasDefault = await tx.partVendor.count({ where: { inventoryItemId: itemId, isDefault: true } });
    if (makeDefault || !hasDefault) await setDefault(tx, itemId, link.id);
  });
}

export async function makeDefaultVendor(itemId: string, vendorId: string) {
  await prisma.$transaction(async (tx) => {
    await lockPart(tx, itemId);
    const link = await tx.partVendor.findFirstOrThrow({ where: { inventoryItemId: itemId, vendorId, active: true } });
    await setDefault(tx, itemId, link.id);
  });
}

/** Takes a vendor off a part. Its prices are kept for if it's added again. */
export async function removePartVendor(itemId: string, vendorId: string) {
  await prisma.$transaction(async (tx) => {
    await lockPart(tx, itemId);
    const links = await tx.partVendor.findMany({ where: { inventoryItemId: itemId } });
    const link = links.find((l) => l.vendorId === vendorId);
    if (!link) return;
    await tx.partVendor.update({ where: { id: link.id }, data: { active: false, isDefault: false } });
    await setDefault(tx, itemId, defaultAfterRemoving(links, link.id));
  });
}
