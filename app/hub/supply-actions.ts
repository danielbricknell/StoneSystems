"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isId, str } from "@/lib/form-data";
import { requireHub, requireHubManager, truckHref } from "@/lib/hub";
import { prisma } from "@/lib/prisma";
import { MAX_COUNT, readCount } from "@/lib/supplies";
import { emailUrgentNeeds } from "@/lib/need-alerts";
import { siteUrl } from "@/lib/quote-link";
import { addSupply, changeSupply, copySupply, nudgeCount, removeSupply, requestRestock, setCount, type Added } from "@/lib/supply-records";
import type { FormResult } from "./actions";

const refresh = () => revalidatePath("/hub", "layout");
const WHOLE = "Counts have to be whole numbers from 0.";
const GONE = "That supply is no longer on this truck.";

const trucks = (n: number) => `${n} ${n === 1 ? "truck" : "trucks"}`;
const noteFor = ({ added, skipped }: Added) => `Added to ${trucks(added)}.${skipped ? ` ${trucks(skipped)} already had it.` : ""}`;

// ---- Counting (crew on their own truck, managers on any) ----

export async function nudge(supplyId: string, by: number): Promise<string | null> {
  const hub = await requireHub();
  if (!isId(supplyId) || !Number.isInteger(by) || Math.abs(by) > MAX_COUNT) return GONE;
  const problem = await nudgeCount(supplyId, by, hub);
  refresh();
  return problem;
}

export async function setTo(supplyId: string, count: number): Promise<string | null> {
  const hub = await requireHub();
  if (!isId(supplyId)) return GONE;
  if (readCount(String(count)) === null) return WHOLE;
  const problem = await setCount(supplyId, count, hub);
  refresh();
  return problem;
}

export async function restock(truckId: string, last: FormResult, _formData: FormData): Promise<FormResult> {
  const hub = await requireHub();
  const { problem, asked } = await requestRestock(truckId, hub);
  await emailUrgentNeeds(asked, siteUrl());
  revalidatePath("/", "layout"); // the number in the sidebar
  return { ...last, problem };
}

// ---- What's on the trucks (managers) ----

export async function addSupplies(truckId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  await requireHubManager();
  const count = readCount(str(formData, "count"));
  const alertBelow = readCount(str(formData, "alertBelow"));
  if (count === null || alertBelow === null) return { ...last, problem: WHOLE };
  const all = formData.get("all") === "on";
  const added = await addSupply(all ? "all" : [truckId], { name: str(formData, "name") ?? "", unit: str(formData, "unit"), count, alertBelow });
  refresh();
  if (added.problem) return { ...last, problem: added.problem };
  return { problem: null, saved: last.saved + 1, note: all ? noteFor(added) : "Supply added." };
}

/** Where a supply is listed, to go back to after changing it. */
async function listOf(supplyId: string): Promise<string> {
  const supply = await prisma.truckSupply.findUnique({ where: { id: supplyId }, include: { depot: { include: { assignedUser: true } } } });
  return supply ? truckHref("/hub/supplies", supply.depotId, supply.depot.assignedUser) : "/hub/supplies";
}

export async function saveSupply(supplyId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  await requireHubManager();
  const alertBelow = readCount(str(formData, "alertBelow"));
  if (alertBelow === null) return { ...last, problem: WHOLE };
  const problem = await changeSupply(supplyId, { name: str(formData, "name") ?? "", unit: str(formData, "unit"), alertBelow });
  if (problem) return { ...last, problem };
  refresh();
  redirect(await listOf(supplyId));
}

export async function copyToTrucks(supplyId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  await requireHubManager();
  const count = readCount(str(formData, "count"));
  if (count === null) return { ...last, problem: WHOLE };
  const ids = formData.getAll("truck").map(String).filter(isId);
  const added = await copySupply(supplyId, ids, count);
  refresh();
  if (added.problem) return { ...last, problem: added.problem };
  return { problem: null, saved: last.saved + 1, note: noteFor(added) };
}

export async function takeOff(supplyId: string) {
  await requireHubManager();
  const list = await listOf(supplyId);
  await removeSupply(supplyId);
  refresh();
  redirect(list);
}
