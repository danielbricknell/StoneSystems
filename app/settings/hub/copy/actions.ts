"use server";

import { revalidatePath } from "next/cache";
import { copyOldHub, type Report } from "@/lib/old-hub-copy";
import type { Choices } from "@/lib/old-hub";
import { requireAdmin } from "@/lib/permissions";

/** Shows what copying would add (`copy` false), or adds it. Null when it isn't the right file. */
export async function checkOrCopy(file: string, choices: Choices | null, copy: boolean): Promise<Report | null> {
  const { userId } = await requireAdmin();
  const report = await copyOldHub(String(file), choices, userId, copy === true && choices !== null);
  if (report?.copied) revalidatePath("/", "layout");
  return report;
}
