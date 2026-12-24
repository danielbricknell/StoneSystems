"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { DepotType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { str } from "@/lib/form-data";

function depotData(formData: FormData) {
  const name = str(formData, "name");
  const type = str(formData, "type") as DepotType | null;
  if (!name || !type) throw new Error("Name and type are required");
  return {
    name,
    type,
    address: str(formData, "address"),
    assignedUserId: str(formData, "assignedUserId"),
  };
}

function refreshDepots() {
  revalidatePath("/offices");
  revalidatePath("/schedule");
  revalidatePath("/inventory", "layout");
}

export async function createDepot(formData: FormData) {
  await requirePermission("edit_jobs");
  await prisma.depot.create({ data: depotData(formData) });
  refreshDepots();
  redirect("/offices");
}

export async function updateDepot(depotId: string, formData: FormData) {
  await requirePermission("edit_jobs");
  await prisma.depot.update({ where: { id: depotId }, data: depotData(formData) });
  refreshDepots();
  redirect("/offices");
}
