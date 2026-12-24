"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission, requirePermission } from "@/lib/permissions";
import { dateOrNull, numberOrNull, str } from "@/lib/form-data";
import { getSetting } from "@/lib/settings";
import { addCalendarDays, businessDateString, isDateString, startOfBusinessDay } from "@/lib/time";
import { readBack } from "@/lib/time-back";
import { parseWork } from "@/lib/time-work";

type Work = { jobId: string | null; category: string | null };

function refreshTime(...jobIds: (string | null)[]) {
  revalidatePath("/time", "layout");
  revalidatePath("/");
  for (const jobId of Array.from(new Set(jobIds))) if (jobId) revalidatePath(`/jobs/${jobId}`);
}

// Starts a timer unless they already have one running. Wrapped in a
// transaction so the "is there an open entry" check and the create happen
// against the same snapshot, closing most of the window for a
// double-click/two-tab race to create two open entries for one person.
async function startTimer(userId: string, work: Work): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    if (await tx.timeEntry.findFirst({ where: { userId, clockOut: null } })) return false;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { laborCostPerHour: true } });
    await tx.timeEntry.create({
      data: { userId, ...work, billable: work.jobId !== null, laborRate: user.laborCostPerHour, clockIn: new Date() },
    });
    return true;
  });
}

// The job or category chosen. A category has to be one from Settings, or the
// one the entry already had.
async function readWork(formData: FormData, current: string | null = null): Promise<Work | null> {
  const work = parseWork(str(formData, "work"));
  if (!work?.category || work.category === current) return work;
  return (await getSetting("timesheets.categories")).includes(work.category) ? work : null;
}

/** People may only touch their own time; approvers may touch anyone's. */
async function requireTimeAccess(userId: string) {
  const session = await requireSession();
  const canApprove = await hasPermission(session.userId, "approve_timesheets");
  if (userId !== session.userId && !canApprove) throw new Error("You can only change your own time");
  return { session, canApprove };
}

export async function clockIn(jobId: string) {
  const session = await requireSession();
  if (!(await startTimer(session.userId, { jobId, category: null }))) redirect(`/jobs/${jobId}?error=already-clocked-in`);
  refreshTime(jobId);
}

// Clock In on the Timesheets page: choose the job or category and, for approvers, who
// (managers clock in for their team).
export async function clockInFromTimesheets(formData: FormData) {
  const session = await requireSession();
  const userId = str(formData, "userId") ?? session.userId;
  await requireTimeAccess(userId);
  const work = await readWork(formData);
  if (!work) redirect("/time?error=missing");
  await prisma.user.findFirstOrThrow({ where: { id: userId, active: true } });
  if (!(await startTimer(userId, work))) redirect("/time?error=open");
  refreshTime(work.jobId);
  redirect("/time");
}

export async function clockOut(timeEntryId: string, formData: FormData) {
  const entry = await prisma.timeEntry.findUniqueOrThrow({ where: { id: timeEntryId } });
  await requireTimeAccess(entry.userId);
  if (entry.clockOut) return; // already clocked out, e.g. in another tab

  const now = new Date();
  const minutes = Math.floor((now.getTime() - entry.clockIn.getTime()) / 60_000);
  const breakMinutes = Math.round(numberOrNull(formData, "breakMinutes") ?? 0);

  await prisma.timeEntry.update({
    where: { id: timeEntryId },
    data: {
      clockOut: now,
      breakMinutes: Math.min(Math.max(breakMinutes, 0), Math.max(minutes, 0)),
      billable: entry.jobId !== null && formData.get("billable") === "on",
      notes: str(formData, "notes"),
    },
  });
  refreshTime(entry.jobId);
}

// ---- Adding and correcting entries by hand -------------------------------------

type EntryInput = {
  userId: string;
  jobId: string | null;
  category: string | null;
  clockIn: Date;
  clockOut: Date | null;
  breakMinutes: number;
  billable: boolean;
  notes: string | null;
};

// The form only holds minutes. If a time wasn't changed, keep it to the second,
// so an untouched start can't slip in front of the previous entry's end.
function keepSeconds(typed: Date | null, stored: Date | null | undefined): Date | null {
  if (typed && stored && typed.getTime() === Math.floor(stored.getTime() / 60_000) * 60_000) return stored;
  return typed;
}

/** Reads the form, or returns the code of what's wrong with it. */
async function readEntry(
  formData: FormData,
  existing: { id: string; category: string | null; clockIn: Date; clockOut: Date | null } | null,
): Promise<EntryInput | string> {
  const userId = str(formData, "userId");
  const work = await readWork(formData, existing?.category);
  const start = keepSeconds(dateOrNull(formData, "clockIn"), existing?.clockIn);
  const end = keepSeconds(dateOrNull(formData, "clockOut"), existing?.clockOut);
  if (!userId || !work || !start) return "missing";

  // Only a timer that's still running may be saved without an end.
  const running = existing !== null && existing.clockOut === null;
  if (!end && !running) return "end";
  if (end && end <= start) return "end";
  const now = new Date();
  if (start > now || (end && end > now)) return "future";

  const breakMinutes = Math.round(numberOrNull(formData, "breakMinutes") ?? 0);
  if (breakMinutes < 0 || (end && breakMinutes * 60_000 > end.getTime() - start.getTime())) return "break";

  const overlapping = await prisma.timeEntry.count({
    where: {
      userId,
      id: existing ? { not: existing.id } : undefined,
      clockIn: { lt: end ?? now },
      OR: [{ clockOut: null }, { clockOut: { gt: start } }],
    },
  });
  if (overlapping > 0) return "overlap";

  return {
    userId,
    ...work,
    clockIn: start,
    clockOut: end,
    breakMinutes,
    billable: work.jobId !== null && formData.get("billable") === "on",
    notes: str(formData, "notes"),
  };
}

function dayHref(entry: { clockIn: Date }) {
  return `/time?view=day&date=${businessDateString(entry.clockIn)}`;
}

export async function createTimeEntry(formData: FormData) {
  const session = await requireSession();
  if (!formData.get("userId")) formData.set("userId", session.userId);
  await requireTimeAccess(str(formData, "userId") ?? session.userId);

  const input = await readEntry(formData, null);
  if (typeof input === "string") {
    const date = (str(formData, "clockIn") ?? "").slice(0, 10);
    const person = str(formData, "userId") ?? "";
    redirect(`/time/new?${new URLSearchParams({ error: input, date, person })}`);
  }
  const person = await prisma.user.findUniqueOrThrow({
    where: { id: input.userId },
    select: { laborCostPerHour: true },
  });
  await prisma.timeEntry.create({ data: { ...input, laborRate: person.laborCostPerHour } });
  refreshTime(input.jobId);
  redirect(dayHref(input));
}

// A correction to approved time has to be approved again. Saving by an
// approver also clears a "Needs review" flag, since they've now checked it.
export async function updateTimeEntry(entryId: string, formData: FormData) {
  const entry = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entryId } });
  const { canApprove } = await requireTimeAccess(entry.userId);
  if (entry.approvalStatus === "approved" && !canApprove) {
    throw new Error("Approved time can only be changed by someone who approves timesheets");
  }
  formData.set("userId", entry.userId);

  const input = await readEntry(formData, entry);
  const back = readBack(formData.get("back"));
  if (typeof input === "string") {
    redirect(`/time/${entryId}?${new URLSearchParams({ error: input, ...(back ? { back } : {}) })}`);
  }
  // Remember the first start time while it differs, for the "Edited" label.
  const firstStart = entry.originalClockIn ?? entry.clockIn;
  const start = keepSeconds(input.clockIn, firstStart) ?? input.clockIn;
  await prisma.timeEntry.update({
    where: { id: entryId },
    data: {
      ...input,
      clockIn: start,
      originalClockIn: start.getTime() === firstStart.getTime() ? null : firstStart,
      approvalStatus: "pending",
      approvedBy: null,
      approvedAt: null,
      ...(canApprove ? { reviewReason: null } : {}),
    },
  });
  refreshTime(entry.jobId, input.jobId);
  redirect(back ?? dayHref(input));
}

export async function deleteTimeEntry(entryId: string) {
  const entry = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entryId } });
  const { canApprove } = await requireTimeAccess(entry.userId);
  if (entry.approvalStatus === "approved" && !canApprove) {
    throw new Error("Approved time can only be deleted by someone who approves timesheets");
  }
  await prisma.timeEntry.delete({ where: { id: entryId } });
  refreshTime(entry.jobId);
  redirect(dayHref(entry));
}

// Timesheets → By person → Approve: approves one person's finished time in a
// range of days. Time added or changed since the page was loaded is left
// pending, so nobody approves hours they haven't seen.
export async function approvePersonTime(userId: string, from: string, to: string, loadedAt: string) {
  const session = await requirePermission("approve_timesheets");
  const seenUntil = new Date(loadedAt);
  if (!isDateString(from) || !isDateString(to) || Number.isNaN(seenUntil.getTime())) {
    throw new Error("Unknown dates.");
  }

  const pending = {
    userId,
    clockIn: { gte: startOfBusinessDay(from), lt: startOfBusinessDay(addCalendarDays(to, 1)) },
    clockOut: { not: null },
    approvalStatus: "pending" as const,
  };
  const { count } = await prisma.timeEntry.updateMany({
    where: { ...pending, updatedAt: { lte: seenUntil } },
    data: { approvalStatus: "approved", approvedBy: session.userId, approvedAt: new Date() },
  });
  const left = await prisma.timeEntry.count({ where: pending });

  revalidatePath("/time", "layout");
  revalidatePath("/jobs", "layout");
  const query = new URLSearchParams({ person: userId, from, to, approved: String(count) });
  if (left > 0) query.set("left", String(left));
  redirect(`/time/by-person?${query}`);
}
