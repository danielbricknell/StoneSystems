"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isId, str } from "@/lib/form-data";
import { requireHub, requireHubManager } from "@/lib/hub";
import { emailUrgentNeeds } from "@/lib/need-alerts";
import { addNeed, cancelNeed, deleteNeed, markNeedsSeen, replyToNeed, setNeedStatus } from "@/lib/need-records";
import { isStatus, isUrgency } from "@/lib/needs";
import { siteUrl } from "@/lib/quote-link";
import { readCount } from "@/lib/supplies";
import type { FormResult } from "./actions";

// The sidebar shows how many are new, so every page is out of date.
const refresh = () => revalidatePath("/", "layout");

export async function askFor(last: FormResult, formData: FormData): Promise<FormResult> {
  const { userId } = await requireHub();
  const typed = str(formData, "quantity");
  const quantity = readCount(typed);
  if (typed && !quantity) return { ...last, problem: "How many has to be a whole number from 1, or blank." };
  const urgency = str(formData, "urgency");
  const id = str(formData, "id");
  const added = await addNeed(userId, {
    what: str(formData, "what") ?? "",
    type: str(formData, "type"),
    quantity,
    urgency: isUrgency(urgency) ? urgency : "whenever",
    notes: str(formData, "notes"),
  }, isId(id) ? id : undefined);
  const problem = "problem" in added ? added.problem : null;
  if ("id" in added && added.id) await emailUrgentNeeds([added.id], siteUrl());
  refresh();
  return { problem, saved: last.saved + (problem ? 0 : 1) };
}

export async function cancelMine(needId: string): Promise<string | null> {
  const { userId } = await requireHub();
  const problem = await cancelNeed(needId, userId);
  refresh();
  return problem;
}

export async function changeStatus(needId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  const { userId } = await requireHubManager();
  const status = str(formData, "status");
  const problem = isStatus(status) ? await setNeedStatus(needId, status, userId) : "Choose a status from the list.";
  refresh();
  return { problem, saved: last.saved + 1 };
}

export async function markOrdered(needId: string, last: FormResult, _formData: FormData): Promise<FormResult> {
  const { userId } = await requireHubManager();
  const problem = await setNeedStatus(needId, "ordered", userId, "requested");
  refresh();
  return { ...last, problem };
}

export async function saveReply(needId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  const { userId } = await requireHubManager();
  const problem = await replyToNeed(needId, str(formData, "reply"), userId);
  refresh();
  return { problem, saved: last.saved + (problem ? 0 : 1) };
}

export async function removeNeed(needId: string): Promise<string | null> {
  await requireHubManager();
  await deleteNeed(needId);
  refresh();
  return null;
}

/** They've seen the new ones up to `newest`, the last one shown. */
export async function seeNeeds(newest: string, open: boolean): Promise<void> {
  const { userId } = await requireHubManager();
  const upTo = new Date(newest);
  if (!Number.isNaN(upTo.getTime())) await markNeedsSeen(userId, upTo);
  refresh();
  if (open) redirect("/hub/team-needs");
}
