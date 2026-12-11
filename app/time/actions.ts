"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { str } from "@/lib/form-data";
import { getSetting } from "@/lib/settings";
import { isDateString } from "@/lib/time";
import { payPeriodContaining, payPeriodCanBeApproved, payPeriodInstants } from "@/lib/pay-periods";

export async function clockIn(jobId: string) {
  const session = await requireSession();

  // Wrapped in a transaction so the "is there an open entry" check and the
  // create happen against the same snapshot, closing most of the window for
  // a double-click/two-tab race to create two open entries for one user.
  const alreadyClockedIn = await prisma.$transaction(async (tx) => {
    const openEntry = await tx.timeEntry.findFirst({
      where: { userId: session.userId, clockOut: null },
    });

    if (openEntry) return true;

    await tx.timeEntry.create({
      data: { userId: session.userId, jobId, clockIn: new Date() },
    });

    return false;
  });

  if (alreadyClockedIn) {
    redirect(`/jobs/${jobId}?error=already-clocked-in`);
  }

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/time");
}

export async function clockOut(timeEntryId: string, jobId: string, formData: FormData) {
  const session = await requireSession();

  const entry = await prisma.timeEntry.findUniqueOrThrow({ where: { id: timeEntryId } });
  if (entry.userId !== session.userId) {
    throw new Error("You can only clock yourself out");
  }

  const breakMinutes = Number(str(formData, "breakMinutes") ?? "0");

  await prisma.timeEntry.update({
    where: { id: timeEntryId },
    data: {
      clockOut: new Date(),
      breakMinutes: Number.isFinite(breakMinutes) ? breakMinutes : 0,
      billable: formData.get("billable") === "on",
      notes: str(formData, "notes"),
    },
  });

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/time");
}

// Timesheets → Pay period → "Approve pay period" (as in Jobber): approves
// every finished time entry clocked in during the period. Only from the
// period's last day on, and not while someone is still clocked in. Approving
// again later picks up entries added since (e.g. synced from a phone).
export async function approvePayPeriod(start: string) {
  const session = await requirePermission("approve_timesheets");
  const settings = await getSetting("timesheets.payPeriod");
  const back = (query: string) => redirect(`/time/pay-period?period=${encodeURIComponent(start)}&${query}`);

  if (!isDateString(start)) throw new Error("Unknown pay period.");
  const period = payPeriodContaining(start, settings);
  if (period.start !== start) back("error=changed");
  if (!payPeriodCanBeApproved(period)) back("error=not-ended");

  const { from, to } = payPeriodInstants(period);
  const inPeriod = { clockIn: { gte: from, lt: to } };
  const stillClockedIn = await prisma.timeEntry.count({ where: { ...inPeriod, clockOut: null } });
  if (stillClockedIn > 0) back("error=clocked-in");

  const now = new Date();
  await prisma.$transaction([
    prisma.payPeriod.upsert({
      where: { startDate_endDate: { startDate: period.start, endDate: period.end } },
      create: { startDate: period.start, endDate: period.end, approvedBy: session.userId, approvedAt: now },
      update: { approvedBy: session.userId, approvedAt: now },
    }),
    prisma.timeEntry.updateMany({
      where: { ...inPeriod, clockOut: { not: null }, approvalStatus: "pending" },
      data: { approvalStatus: "approved", approvedBy: session.userId, approvedAt: now },
    }),
  ]);

  revalidatePath("/time", "layout");
  revalidatePath("/jobs", "layout");
  back("approved=1");
}
