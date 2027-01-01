"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { can, requireLevel } from "@/lib/permissions";
import { dateOrNull, numberOrNull, str } from "@/lib/form-data";
import { getSetting } from "@/lib/settings";
import { addCalendarDays, businessDateString, isDateString, startOfBusinessDay } from "@/lib/time";
import { TO_APPROVE } from "@/lib/time-approval";
import { readBack } from "@/lib/time-back";
import { GENERAL, isGeneral, onJob, onRequest, parseWork, workHref, workValue, type Work } from "@/lib/time-work";
import { GENERAL_WORK, createTimer, lockTimers, openTimers, switchTimer } from "@/lib/timers";

type OnPage = Pick<Work, "jobId" | "requestId">;

function refreshTime(...entries: OnPage[]) {
  revalidatePath("/", "layout"); // the running-timer bar is on every page
  revalidatePath("/time", "layout");
  for (const href of Array.from(new Set(entries.map(workHref)))) if (href) revalidatePath(href);
}

// Starts a timer, stopping the one that's running (Jobber does the same).
// Returns false if they're already on that very timer, e.g. after a double tap.
async function startTimer(userId: string, work: Work): Promise<boolean> {
  const stopped = await prisma.$transaction(async (tx) => {
    await lockTimers(tx, userId);
    const open = await openTimers(tx, userId);
    if (open.some((e) => workValue(e) === workValue(work))) return null;
    await switchTimer(tx, userId, work, new Date());
    return open;
  });
  if (!stopped) return false;
  refreshTime(work, ...stopped);
  return true;
}

// The job, assessment or category chosen. A category has to be one from Settings, or the
// one the entry already had.
async function readWork(formData: FormData, current: string | null = null): Promise<Work | null> {
  const work = parseWork(str(formData, "work"));
  if (!work?.category || work.category === GENERAL || work.category === current) return work;
  return (await getSetting("timesheets.categories")).includes(work.category) ? work : null;
}

/** People may only touch their own time; approvers may touch anyone's. Typing in or changing times needs more than using the timer. */
async function requireTimeAccess(userId: string, level: "own_timers" | "own" = "own") {
  const session = await requireSession();
  const canApprove = await can(session.userId, "time", "all");
  if (userId !== session.userId && !canApprove) throw new Error("You can only change your own time");
  if (!(await can(session.userId, "time", level))) throw new Error("You don't have permission to do that.");
  return { session, canApprove };
}

export async function clockIn(jobId: string) {
  const session = await requireLevel("time", "own_timers");
  await startTimer(session.userId, onJob(jobId));
}

// Clock In on a request: time on its assessment.
export async function clockInOnRequest(requestId: string) {
  const session = await requireLevel("time", "own_timers");
  await startTimer(session.userId, onRequest(requestId));
}

// Clock In on Home: General time, until a job's timer is started.
export async function clockInGeneral() {
  const session = await requireLevel("time", "own_timers");
  await startTimer(session.userId, GENERAL_WORK);
}

// Clock In on the Timesheets page: choose the job, assessment or category and, for approvers, who
// (managers clock in for their team).
export async function clockInFromTimesheets(formData: FormData) {
  const session = await requireLevel("time", "own_timers");
  const userId = str(formData, "userId") ?? session.userId;
  await requireTimeAccess(userId, "own_timers");
  const work = await readWork(formData);
  if (!work) redirect("/time?error=missing");
  await prisma.user.findFirstOrThrow({ where: { id: userId, active: true } });
  if (!(await startTimer(userId, work))) redirect("/time?error=open");
  redirect("/time");
}

// Stops one timer. "Clock Out" means off the clock; only a job's or request's Stop Timer
// button (which sends `resume`) goes back to General time.
export async function clockOut(timeEntryId: string, formData: FormData) {
  const { userId } = await prisma.timeEntry.findUniqueOrThrow({ where: { id: timeEntryId } });
  // Anyone may stop their own, also when time tracking was taken away while it ran.
  const session = await requireSession();
  if (userId !== session.userId) await requireTimeAccess(userId, "own_timers");
  const mayResume = await can(userId, "time", "own_timers");

  const { entry, resumed } = await prisma.$transaction(async (tx) => {
    await lockTimers(tx, userId);
    const entry = await tx.timeEntry.findUniqueOrThrow({ where: { id: timeEntryId } });
    // Already stopped, e.g. in another tab: just show how things are now.
    if (entry.clockOut) return { entry, resumed: false };

    const end = new Date(Math.max(Date.now(), entry.clockIn.getTime()));
    const minutes = Math.floor((end.getTime() - entry.clockIn.getTime()) / 60_000);
    const breakMinutes = Math.round(numberOrNull(formData, "breakMinutes") ?? 0);
    await tx.timeEntry.update({
      where: { id: timeEntryId },
      data: {
        clockOut: end,
        breakMinutes: Math.min(Math.max(breakMinutes, 0), minutes),
        billable: entry.jobId !== null && formData.get("billable") === "on",
        ...(formData.has("notes") ? { notes: str(formData, "notes") } : {}),
      },
    });
    const resume = mayResume && entry.resumeGeneral && formData.get("resume") === "on";
    if (resume) await createTimer(tx, userId, GENERAL_WORK, end);
    return { entry, resumed: resume };
  });
  refreshTime(entry);
  const href = workHref(entry);
  if (resumed && href) redirect(`${href}?timer=general`);
}

// Clock Out on the bar shown on every page: whatever I'm timing, I'm done.
export async function clockOutNow() {
  const session = await requireSession();
  const stopped = await prisma.$transaction(async (tx) => {
    await lockTimers(tx, session.userId);
    const open = await openTimers(tx, session.userId);
    const now = Date.now();
    for (const entry of open) {
      await tx.timeEntry.update({
        where: { id: entry.id },
        data: { clockOut: new Date(Math.max(now, entry.clockIn.getTime())) },
      });
    }
    return open;
  });
  refreshTime(...stopped);
}

// ---- Adding and correcting entries by hand -------------------------------------

type EntryInput = Work & {
  userId: string;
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
  before: { id: string; clockIn: Date } | null = null,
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

  // General time that ended when this started moves with it, but can't vanish.
  const moves = before !== null && start > before.clockIn ? [before.id] : [];
  const overlapping = await prisma.timeEntry.count({
    where: {
      userId,
      id: { notIn: [...(existing ? [existing.id] : []), ...moves] },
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
  refreshTime(input);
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

  // Starting this stopped General time at the same moment. Correcting the
  // start ("I forgot to start the job") moves the end of General with it.
  const stopped = await prisma.timeEntry.findFirst({
    where: { userId: entry.userId, id: { not: entry.id }, clockOut: entry.clockIn, approvalStatus: "pending" },
  });
  const before = stopped && isGeneral(stopped) ? stopped : null;

  const input = await readEntry(formData, entry, before);
  const back = readBack(formData.get("back"));
  if (typeof input === "string") {
    redirect(`/time/${entryId}?${new URLSearchParams({ error: input, ...(back ? { back } : {}) })}`);
  }
  // Remember the first start time while it differs, for the "Edited" label.
  const firstStart = entry.originalClockIn ?? entry.clockIn;
  const start = keepSeconds(input.clockIn, firstStart) ?? input.clockIn;
  const saveEntry = prisma.timeEntry.update({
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
  const moveGeneral =
    before && start.getTime() !== entry.clockIn.getTime()
      ? [prisma.timeEntry.update({ where: { id: before.id }, data: { clockOut: start } })]
      : [];
  await prisma.$transaction([saveEntry, ...moveGeneral]);
  refreshTime(entry, input);
  redirect(back ?? dayHref(input));
}

export async function deleteTimeEntry(entryId: string, back: string | null) {
  const entry = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entryId } });
  const { canApprove } = await requireTimeAccess(entry.userId);
  if (entry.approvalStatus === "approved" && !canApprove) {
    throw new Error("Approved time can only be deleted by someone who approves timesheets");
  }
  await prisma.timeEntry.delete({ where: { id: entryId } });
  refreshTime(entry);
  redirect(readBack(back) ?? dayHref(entry));
}

// ---- Approving (Timesheets → Approve time) -------------------------------------

function refreshApprovals() {
  revalidatePath("/", "layout");
  revalidatePath("/time", "layout");
  revalidatePath("/jobs", "layout");
}

function approveTimeHref(userId: string, from: string, to: string, extra: Record<string, string> = {}) {
  return `/time/by-person?${new URLSearchParams({ person: userId, from, to, ...extra })}`;
}

// Approves all of one person's finished time in a range of days, except
// entries that need review: those are approved one at a time. Time added or
// changed since the page was loaded is left too, so nobody approves hours
// they haven't seen.
export async function approvePersonTime(userId: string, from: string, to: string, loadedAt: string) {
  const session = await requireLevel("time", "all");
  const seenUntil = new Date(loadedAt);
  if (!isDateString(from) || !isDateString(to) || Number.isNaN(seenUntil.getTime())) {
    throw new Error("Unknown dates.");
  }

  const toApprove = {
    ...TO_APPROVE,
    userId,
    clockIn: { gte: startOfBusinessDay(from), lt: startOfBusinessDay(addCalendarDays(to, 1)) },
    reviewReason: null,
  };
  // The time of approval identifies this batch, for Undo.
  const approvedAt = new Date();
  const { count } = await prisma.timeEntry.updateMany({
    where: { ...toApprove, updatedAt: { lte: seenUntil } },
    data: { approvalStatus: "approved", approvedBy: session.userId, approvedAt },
  });
  const left = await prisma.timeEntry.count({ where: toApprove });

  refreshApprovals();
  redirect(
    approveTimeHref(userId, from, to, {
      approved: String(count),
      ...(count > 0 ? { batch: approvedAt.toISOString() } : {}),
      ...(left > 0 ? { left: String(left) } : {}),
    }),
  );
}

/** Undo on the "Approved 5 entries" message: that approval, not earlier ones. */
export async function undoPersonApproval(userId: string, from: string, to: string, batch: string) {
  const session = await requireLevel("time", "all");
  const approvedAt = new Date(batch);
  if (Number.isNaN(approvedAt.getTime())) throw new Error("Unknown approval.");
  const { count } = await prisma.timeEntry.updateMany({
    where: { userId, approvedAt, approvedBy: session.userId, approvalStatus: "approved" },
    data: { approvalStatus: "pending", approvedBy: null, approvedAt: null },
  });
  refreshApprovals();
  redirect(approveTimeHref(userId, from, to, { undone: String(count) }));
}

// Approve on one row; also how an entry that needs review is settled. Stays on
// the page. If the entry changed since the page was loaded, the row just shows
// it as it is now, and says so.
export async function approveEntry(entryId: string, loadedAt: string): Promise<{ changed: boolean }> {
  const session = await requireLevel("time", "all");
  const seenUntil = new Date(loadedAt);
  if (Number.isNaN(seenUntil.getTime())) throw new Error("Unknown time.");
  const { count } = await prisma.timeEntry.updateMany({
    where: { ...TO_APPROVE, id: entryId, updatedAt: { lte: seenUntil } },
    data: { approvalStatus: "approved", approvedBy: session.userId, approvedAt: new Date() },
  });
  refreshApprovals();
  return { changed: count === 0 };
}

export async function undoEntryApproval(entryId: string): Promise<{ changed: boolean }> {
  await requireLevel("time", "all");
  await prisma.timeEntry.updateMany({
    where: { id: entryId, approvalStatus: "approved" },
    data: { approvalStatus: "pending", approvedBy: null, approvedAt: null },
  });
  refreshApprovals();
  return { changed: false };
}
