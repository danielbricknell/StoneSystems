// Every change to what trucks carry goes through here (Employee Hub).
// Server-only. Nothing here touches Inventory stock or QuickBooks.
//
// `problem` is what to tell the person, or null when it worked.

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { OPEN_STATUSES } from "./needs";
import { oneAtATime } from "./one-at-a-time";
import { prisma } from "./prisma";
import { isLow, MAX_COUNT, restockFor, sameName, supplyName } from "./supplies";

type Tx = Prisma.TransactionClient;
type Result = string | null;
type Who = { userId: string; manages: boolean };
export type Added = { problem: Result; added: number; skipped: number };

const GONE = "That supply is no longer on this truck.";
// Needs for restocking are made and reopened under the same name (need-records.ts).
export const SUPPLIES = "truck-supplies";

/** What can be a supply: anything from Products & Services you can carry. */
export const CARRIED: Prisma.InventoryItemWhereInput = {
  active: true,
  OR: [{ qboItemType: null }, { qboItemType: { notIn: ["Service", "Group"] } }],
};

/** The item with this name, if there is one. */
async function itemNamed(tx: Tx, name: string): Promise<{ id: string; name: string } | null> {
  return tx.inventoryItem.findFirst({
    where: { ...CARRIED, name: { equals: name, mode: "insensitive" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
}

type Supply = { name: string; itemId: string | null; unit: string | null; count: number; alertBelow: number };

/** Puts a supply on trucks, leaving out the ones that have it. */
async function putOn(tx: Tx, depotIds: string[], supply: Supply): Promise<Added> {
  const trucks = await tx.depot.findMany({
    where: { id: { in: depotIds }, type: "vehicle" },
    include: { supplies: { include: { item: { select: { name: true } } } } },
  });
  if (trucks.length === 0) return { problem: "Choose a truck.", added: 0, skipped: 0 };
  const without = trucks.filter(
    ({ supplies }) => !supplies.some((s) => (supply.itemId && s.itemId === supply.itemId) || sameName(supplyName(s), supply.name)),
  );
  await tx.truckSupply.createMany({ data: without.map(({ id }) => ({ ...supply, depotId: id })) });
  const skipped = trucks.length - without.length;
  const problem = without.length > 0 ? null : trucks.length === 1 ? `${supply.name} is already on ${trucks[0]!.name}.` : `Every truck already has ${supply.name}.`;
  return { problem, added: without.length, skipped };
}

/** Adds a supply to the trucks given, or to all of them. */
export function addSupply(
  depotIds: string[] | "all",
  input: { name: string; unit: string | null; count: number; alertBelow: number },
): Promise<Added> {
  return oneAtATime(SUPPLIES, async (tx) => {
    const typed = input.name.trim();
    if (!typed) return { problem: "Enter what it is.", added: 0, skipped: 0 };
    const item = await itemNamed(tx, typed);
    const ids = depotIds === "all" ? (await tx.depot.findMany({ where: { type: "vehicle" }, select: { id: true } })).map((d) => d.id) : depotIds;
    return putOn(tx, ids, { ...input, name: item?.name ?? typed, itemId: item?.id ?? null });
  });
}

/** Puts the same supply on other trucks, each with its own count from then on. */
export function copySupply(supplyId: string, depotIds: string[], count: number): Promise<Added> {
  return oneAtATime(SUPPLIES, async (tx) => {
    const supply = await tx.truckSupply.findUnique({ where: { id: supplyId }, include: { item: { select: { name: true } } } });
    if (!supply) return { problem: GONE, added: 0, skipped: 0 };
    const { itemId, unit, alertBelow } = supply;
    return putOn(tx, depotIds, { name: supplyName(supply), itemId, unit, alertBelow, count });
  });
}

export function changeSupply(supplyId: string, input: { name: string; unit: string | null; alertBelow: number }): Promise<Result> {
  return oneAtATime(SUPPLIES, async (tx) => {
    const typed = input.name.trim();
    if (!typed) return "Enter what it is.";
    const supply = await tx.truckSupply.findUnique({
      where: { id: supplyId },
      include: { item: { select: { id: true, name: true } }, depot: { include: { supplies: { include: { item: { select: { name: true } } } } } } },
    });
    if (!supply) return GONE;
    // The same name keeps its item, also one that's inactive by now.
    const kept = supply.item && sameName(supplyName(supply), typed) ? { id: supply.item.id, name: supplyName(supply) } : null;
    const item = kept ?? (await itemNamed(tx, typed));
    const name = item?.name ?? typed;
    const taken = supply.depot.supplies.some((s) => s.id !== supplyId && ((item && s.itemId === item.id) || sameName(supplyName(s), name)));
    if (taken) return `${name} is already on ${supply.depot.name}.`;
    await tx.truckSupply.update({
      where: { id: supplyId },
      data: { name, itemId: item?.id ?? null, unit: input.unit, alertBelow: input.alertBelow },
    });
    return null;
  });
}

/** Takes it off the truck. What was asked for stays. */
export async function removeSupply(supplyId: string): Promise<void> {
  await oneAtATime(SUPPLIES, (tx) => tx.truckSupply.deleteMany({ where: { id: supplyId } }));
}

/** Supplies this person may count: everyone's, or those on their own trucks. */
const countedBy = ({ userId, manages }: Who): Prisma.TruckSupplyWhereInput => (manages ? {} : { depot: { assignedUserId: userId } });

/** So many more or fewer, never below 0. Added up in the database, so taps at the same moment all count. */
export async function nudgeCount(supplyId: string, by: number, who: Who): Promise<Result> {
  const changed = await prisma.$executeRaw`
    UPDATE "truck_supplies" s
    SET "count" = LEAST(${MAX_COUNT}::int, GREATEST(0, s."count" + ${by}::int)), "updated_at" = ${new Date()}
    FROM "depots" d
    WHERE s."id" = ${supplyId}::uuid AND d."id" = s."depot_id"
      AND (${who.manages}::boolean OR d."assigned_user_id" = ${who.userId}::uuid)`;
  return changed ? null : GONE;
}

export async function setCount(supplyId: string, count: number, who: Who): Promise<Result> {
  const { count: changed } = await prisma.truckSupply.updateMany({ where: { id: supplyId, ...countedBy(who) }, data: { count } });
  return changed ? null : GONE;
}

/** Asks for everything that's low on a truck, except what's already asked for. */
export function requestRestock(depotId: string, who: Who): Promise<{ problem: Result; asked: string[] }> {
  return oneAtATime(SUPPLIES, async (tx) => {
    const supplies = await tx.truckSupply.findMany({
      where: { depotId, ...countedBy(who), needs: { none: { status: { in: [...OPEN_STATUSES] } } } },
      include: { item: { select: { name: true } } },
    });
    const low = supplies.filter(isLow);
    if (low.length === 0) return { problem: "Nothing is low that hasn't been asked for already.", asked: [] };
    const asked = low.map(() => randomUUID());
    await tx.need.createMany({
      data: low.map((supply, i) => ({
        id: asked[i],
        requestedById: who.userId,
        what: supplyName(supply),
        restock: true,
        depotId,
        supplyId: supply.id,
        notes: `Had ${supply.count}${supply.unit ? ` ${supply.unit}` : ""}, alert below ${supply.alertBelow}.`,
        ...restockFor(supply),
      })),
    });
    return { problem: null, asked };
  });
}

/** Before items are deleted: their names stay on the trucks as typed names. */
export async function keepSupplyNames(tx: Tx): Promise<void> {
  // Without what QuickBooks adds to inactive ones, as in supplyName.
  await tx.$executeRaw`UPDATE "truck_supplies" s SET "name" = regexp_replace(i."name", ' [(]deleted[)]$', '') FROM "inventory_items" i WHERE i."id" = s."item_id"`;
}
