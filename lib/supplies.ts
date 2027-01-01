// What counts as low on a truck, and what to ask for (Employee Hub). No
// database here, so the browser and the tests can use it.

export const MAX_COUNT = 99_999;

/** A count as typed: a whole number from 0, or null when it isn't one. */
export function readCount(text: string | null): number | null {
  const typed = text?.trim() ?? "";
  return /^\d{1,5}$/.test(typed) ? Number(typed) : null;
}

export const isLow = (supply: { count: number; alertBelow: number }): boolean => supply.count < supply.alertBelow;

/** Enough to reach the alert level, and urgent when there's nothing left. */
export function restockFor(supply: { count: number; alertBelow: number }): { quantity: number; urgency: "urgent" | "week" } {
  return { quantity: Math.max(1, supply.alertBelow - supply.count), urgency: supply.count === 0 ? "urgent" : "week" };
}

export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The item's name today, or what was typed. QuickBooks renames inactive items "Name (deleted)". */
export const supplyName = (supply: { name: string; item: { name: string } | null }): string =>
  supply.item?.name.replace(/ \(deleted\)$/, "") ?? supply.name;
