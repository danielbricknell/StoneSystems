"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission, requirePermission } from "@/lib/permissions";
import { numberOrNull, str } from "@/lib/form-data";
import { saveUploadedFile } from "@/lib/storage";
import { businessDateString, isDateString } from "@/lib/time";
import { MAX_RECEIPT_BYTES, RECEIPT_TYPES } from "./receipt-limits";

function refreshExpense(...jobIds: (string | null)[]) {
  revalidatePath("/expenses", "layout");
  revalidatePath("/vendors", "layout");
  for (const jobId of jobIds) if (jobId) revalidatePath(`/jobs/${jobId}`);
}

// People can change their own expenses until the office has reviewed them;
// anyone who may see the figures can change any.
async function requireExpenseAccess(expenseId: string) {
  const session = await requireSession();
  const [expense, seesAll] = await Promise.all([
    prisma.expense.findUniqueOrThrow({ where: { id: expenseId } }),
    hasPermission(session.userId, "view_financials"),
  ]);
  if (!seesAll && (expense.enteredBy !== session.userId || expense.reviewedAt)) {
    throw new Error("You can only change your own expenses, until they're reviewed");
  }
  return { session, seesAll, expense };
}

/** Reads the form, or returns the code of what's wrong with it. */
async function readExpense(
  formData: FormData,
  userId: string,
  seesAll: boolean,
  current: { reimburseToId: string | null } | null = null,
) {
  const name = str(formData, "name");
  const spentOn = str(formData, "spentOn");
  const amount = Math.round((numberOrNull(formData, "amount") ?? 0) * 100) / 100;
  if (!name || !isDateString(spentOn) || amount <= 0) return "missing";
  if (spentOn > businessDateString()) return "future";

  const file = formData.get("receipt");
  const hasFile = file instanceof File && file.size > 0;
  if (hasFile && (!RECEIPT_TYPES.includes(file.type) || file.size > MAX_RECEIPT_BYTES)) return "receipt";

  const reimburseToId = str(formData, "reimburseToId");
  return {
    name,
    spentOn,
    amount,
    description: str(formData, "description"),
    jobId: str(formData, "jobId"),
    vendorId: str(formData, "vendorId"),
    // Only the office can say someone else gets paid back.
    reimburseToId:
      seesAll || reimburseToId === userId || reimburseToId === current?.reimburseToId ? reimburseToId : null,
    ...(hasFile
      ? { receiptUrl: await saveUploadedFile(file) }
      : formData.get("removeReceipt") === "on"
        ? { receiptUrl: null }
        : {}),
  };
}

export async function createExpense(formData: FormData) {
  const session = await requireSession();
  const data = await readExpense(formData, session.userId, await hasPermission(session.userId, "view_financials"));
  const fromJob = str(formData, "fromJob");
  if (typeof data === "string") {
    redirect(`/expenses/new?${new URLSearchParams({ error: data, ...(fromJob ? { job: fromJob } : {}) })}`);
  }
  await prisma.expense.create({ data: { ...data, enteredBy: session.userId } });
  refreshExpense(data.jobId);
  redirect(fromJob && fromJob === data.jobId ? `/jobs/${fromJob}` : "/expenses");
}

export async function updateExpense(expenseId: string, formData: FormData) {
  const { session, seesAll, expense } = await requireExpenseAccess(expenseId);
  const data = await readExpense(formData, session.userId, seesAll, expense);
  if (typeof data === "string") redirect(`/expenses/${expenseId}?error=${data}`);
  await prisma.expense.update({ where: { id: expenseId }, data });
  refreshExpense(expense.jobId, data.jobId);
  redirect("/expenses");
}

export async function setExpenseReviewed(expenseId: string, reviewed: boolean) {
  const session = await requirePermission("view_financials");
  const expense = await prisma.expense.update({
    where: { id: expenseId },
    data: reviewed
      ? { reviewedBy: session.userId, reviewedAt: new Date() }
      : { reviewedBy: null, reviewedAt: null },
  });
  refreshExpense(expense.jobId);
}

export async function deleteExpense(expenseId: string) {
  const { expense } = await requireExpenseAccess(expenseId);
  await prisma.expense.delete({ where: { id: expenseId } });
  refreshExpense(expense.jobId);
  redirect("/expenses");
}
