// Inventory → Stock Report: every active item whose stock is tracked, with
// its stock on hand and what that stock is worth. Shared by the page and its
// CSV download, so both always show the same rows. Server-only.

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getSetting } from "./settings";

export type StockStatus = "ok" | "low" | "out";
export const STOCK_FILTERS = ["all", "low", "out"] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  ok: "In stock",
  low: "Low stock",
  out: "Out of stock",
};

export type StockRow = {
  id: string;
  name: string;
  sku: string | null;
  depot: string | null;
  onHand: number;
  unitCost: number | null;
  unitPrice: number | null;
  valueAtCost: number | null;
  valueAtPrice: number | null;
  status: StockStatus;
};

export type StockReport = {
  rows: StockRow[];
  lowStockThreshold: number;
  totals: { items: number; units: number; valueAtCost: number; valueAtPrice: number; low: number; out: number };
};

const round2 = (n: number) => Math.round(n * 100) / 100;

// Same rule as the green / amber / red StockBadge.
export function stockStatus(onHand: number, lowStockThreshold: number): StockStatus {
  return onHand <= 0 ? "out" : onHand <= lowStockThreshold ? "low" : "ok";
}

// QuickBooks renames inactive items "Name (deleted)".
const displayName = (name: string) => name.replace(/ \(deleted\)$/, "");

export async function stockReport(params: {
  depotId?: string | null;
  status?: StockFilter;
  q?: string;
}): Promise<StockReport> {
  const q = params.q?.trim();
  const where: Prisma.InventoryItemWhereInput = {
    active: true,
    quantityOnHand: { not: null },
    ...(params.depotId ? { depotId: params.depotId } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { sku: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [items, lowStockThreshold] = await Promise.all([
    prisma.inventoryItem.findMany({ where, orderBy: { name: "asc" }, include: { depot: true } }),
    getSetting("inventory.lowStockThreshold"),
  ]);

  const allRows: StockRow[] = items.map((item) => {
    const onHand = item.quantityOnHand!.toNumber();
    const unitCost = item.unitCost?.toNumber() ?? null;
    const unitPrice = item.unitPrice?.toNumber() ?? null;
    // Stock below zero (sold before it was received) isn't worth anything.
    const valued = Math.max(onHand, 0);
    return {
      id: item.id,
      name: displayName(item.name),
      sku: item.sku,
      depot: item.depot?.name ?? null,
      onHand,
      unitCost,
      unitPrice,
      valueAtCost: unitCost === null ? null : round2(valued * unitCost),
      valueAtPrice: unitPrice === null ? null : round2(valued * unitPrice),
      status: stockStatus(onHand, lowStockThreshold),
    };
  });

  const status = params.status ?? "all";
  const rows = status === "all" ? allRows : allRows.filter((row) => row.status === status);

  const totals = {
    items: rows.length,
    units: round2(rows.reduce((sum, row) => sum + Math.max(row.onHand, 0), 0)),
    valueAtCost: round2(rows.reduce((sum, row) => sum + (row.valueAtCost ?? 0), 0)),
    valueAtPrice: round2(rows.reduce((sum, row) => sum + (row.valueAtPrice ?? 0), 0)),
    // Counted across the whole (unfiltered) list, for the tab labels.
    low: allRows.filter((row) => row.status === "low").length,
    out: allRows.filter((row) => row.status === "out").length,
  };

  return { rows, lowStockThreshold, totals };
}
