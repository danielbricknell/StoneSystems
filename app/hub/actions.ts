"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { str } from "@/lib/form-data";
import { requireHub, requireHubManager, toolList } from "@/lib/hub";
import { prisma } from "@/lib/prisma";
import { addTool, changeTool, moveTool, setToolActive } from "@/lib/tool-records";

// What a form shows after saving: what went wrong, or that it worked.
// `saved` counts up, so a form can empty itself after each one.
export type FormResult = { problem: string | null; saved: number };

const isId = (value: string | null): value is string => !!value && /^[0-9a-f-]{36}$/i.test(value);

const refresh = () => revalidatePath("/hub", "layout");

async function add(last: FormResult, formData: FormData, place: { depotId: string | null; company: boolean }): Promise<FormResult> {
  const { userId } = await requireHubManager();
  if (!isId(place.depotId)) return { ...last, problem: "Choose the office the tool belongs to." };
  const holderId = str(formData, "holderId");
  const problem = await addTool({
    depotId: place.depotId,
    company: place.company,
    number: str(formData, "number"),
    description: str(formData, "description") ?? "",
    holderId: isId(holderId) ? holderId : null,
    by: userId,
  });
  refresh();
  return { problem, saved: last.saved + (problem ? 0 : 1) };
}

export async function addTruckTool(truckId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  return add(last, formData, { depotId: truckId, company: false });
}

export async function addCompanyTool(last: FormResult, formData: FormData): Promise<FormResult> {
  return add(last, formData, { depotId: str(formData, "depotId"), company: true });
}

/** Where a tool is listed, to go back to after changing it. */
async function listOf(toolId: string): Promise<string> {
  const tool = await prisma.tool.findUniqueOrThrow({ where: { id: toolId }, include: { depot: { include: { assignedUser: true } } } });
  return toolList(tool);
}

export async function saveTool(toolId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  await requireHubManager();
  const depotId = str(formData, "depotId");
  const problem = isId(depotId)
    ? await changeTool(toolId, { depotId, number: str(formData, "number") ?? "", description: str(formData, "description") ?? "" })
    : "Choose where the tool belongs.";
  if (problem) return { ...last, problem };
  refresh();
  redirect(await listOf(toolId));
}

export async function removeTool(toolId: string) {
  await requireHubManager();
  await setToolActive(toolId, false);
  refresh();
  redirect(await listOf(toolId));
}

export async function putToolBack(toolId: string, last: FormResult, _formData: FormData): Promise<FormResult> {
  await requireHubManager();
  const problem = await setToolActive(toolId, true);
  refresh();
  return { ...last, problem };
}

/** Sign out, sign in, or (managers) hand to someone else. An empty "to" is back in. */
export async function holdTool(toolId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  const { userId, manages } = await requireHub();
  const to = str(formData, "to");
  const problem = to && !isId(to) ? "Choose someone from the list." : await moveTool(toolId, to, { userId, manages, from: str(formData, "from") });
  refresh();
  // Counted on a problem too, so the box goes back to who really has it.
  return { problem, saved: last.saved + 1 };
}
