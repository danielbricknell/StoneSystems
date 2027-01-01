"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { DepotType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireLevel } from "@/lib/permissions";
import { str } from "@/lib/form-data";
import { MAX_PREFIX_LENGTH, readPrefix } from "@/lib/tools";

function depotData(formData: FormData) {
  const name = str(formData, "name");
  const type = str(formData, "type") as DepotType | null;
  if (!name || !type) throw new Error("Name and type are required");
  return {
    name,
    type,
    address: str(formData, "address"),
    assignedUserId: str(formData, "assignedUserId"),
    toolPrefix: type === "vehicle" ? readPrefix(str(formData, "toolPrefix")) : null,
  };
}

/** Why it can't be saved like this, or null. */
async function depotProblem(data: ReturnType<typeof depotData>, depotId?: string): Promise<string | null> {
  const { toolPrefix, type } = data;
  if (toolPrefix === "invalid") {
    return `A tool number prefix is up to ${MAX_PREFIX_LENGTH} letters, digits or dashes, without spaces.`;
  }
  if (toolPrefix) {
    const other = await prisma.depot.findFirst({ where: { toolPrefix, ...(depotId ? { id: { not: depotId } } : {}) } });
    if (other) return `${other.name} already uses the tool number prefix ${toolPrefix}. Choose another, so labels don't clash.`;
  }
  if (depotId) {
    const misplaced = await prisma.tool.count({ where: { depotId, active: true, company: type === "vehicle" } });
    if (misplaced > 0) {
      return type === "vehicle"
        ? "Company tools belong to this office, so it can't become a vehicle. Move them to another office first."
        : "Tools are kept in this vehicle, so it can't become an office. Move them to another vehicle first.";
    }
    if (type !== "vehicle" && (await prisma.truckSupply.count({ where: { depotId } })) > 0) {
      return "This vehicle has supplies, so it can't become an office. Take them off it in the Employee Hub first.";
    }
  }
  return null;
}

function refreshDepots() {
  revalidatePath("/offices");
  revalidatePath("/schedule");
  revalidatePath("/inventory", "layout");
  revalidatePath("/hub", "layout");
}

// Both return what's wrong, to show in the form; otherwise they go to the list.
export async function createDepot(_last: string | null, formData: FormData): Promise<string | null> {
  await requireLevel("offices", "edit");
  const data = depotData(formData);
  const problem = await depotProblem(data);
  if (problem) return problem;
  await prisma.depot.create({ data });
  refreshDepots();
  redirect("/offices");
}

export async function updateDepot(depotId: string, _last: string | null, formData: FormData): Promise<string | null> {
  await requireLevel("offices", "edit");
  const data = depotData(formData);
  const problem = await depotProblem(data, depotId);
  if (problem) return problem;
  await prisma.depot.update({ where: { id: depotId }, data });
  refreshDepots();
  redirect("/offices");
}
