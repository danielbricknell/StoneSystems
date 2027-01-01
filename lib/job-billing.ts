// Keeps a job's status in step with its invoices. Server-only.

import { JobStatus, Prisma } from "@prisma/client";
import { scheduleState } from "./payment-schedule";
import { storedSchedule } from "./recurrence";
import { jobTerm, reminderDays, reminderIsOpen, storedBilling, visitIsBilled, visitsToBill } from "./recurring-billing";
import { businessDateString } from "./time";
import { totalsFor } from "./totals";

type Tx = Prisma.TransactionClient;

/** Takes hold of the job, so two people (or a double click) can't bill the same part twice. */
export async function lockJobBilling(tx: Tx, jobId: string) {
  await tx.$queryRaw`SELECT 1 FROM jobs WHERE id = ${jobId}::uuid FOR UPDATE`;
  const job = await tx.job.findUniqueOrThrow({
    where: { id: jobId },
    include: {
      lineItems: { orderBy: { createdAt: "asc" } },
      invoices: { where: { status: { not: "void" } }, include: { payments: true, lineItems: true } },
      paymentSchedule: { orderBy: { position: "asc" } },
      appointments: { orderBy: { startTime: "asc" }, include: { invoices: { select: { id: true, status: true } } } },
      invoiceReminders: { orderBy: [{ dueOn: "asc" }, { createdAt: "asc" }], include: { invoice: { select: { id: true, status: true } } } },
    },
  });
  const total = totalsFor(job.lineItems, job).total;
  return { job, total, state: scheduleState(total, withInvoices(job.paymentSchedule, job.invoices), job.invoices) };
}

/** Each payment of the schedule with its own invoices. */
export function withInvoices<T extends { id: string }, I extends { paymentScheduleItemId: string | null }>(
  items: T[],
  invoices: I[],
) {
  return items.map((item) => ({ ...item, invoices: invoices.filter((i) => i.paymentScheduleItemId === item.id) }));
}

/**
 * A job is archived ("invoiced") once it's completed and all of it is invoiced,
 * in either order: an invoice doesn't finish a job, as in Jobber. Until then a
 * completed one requires invoicing, also when its invoice is voided or deleted.
 */
export async function syncJobBilling(tx: Tx, jobId: string) {
  const { job, state } = await lockJobBilling(tx, jobId);
  if (billedAsRecurring(job)) return syncReminders(tx, job);
  const scheduled = state.rows.length > 0;
  const allInvoiced = scheduled ? state.openCount === 0 && state.remaining <= 0 : job.invoices.length > 0;
  if (job.status === "invoiced" && !allInvoiced) {
    await tx.job.update({ where: { id: jobId }, data: { status: JobStatus.completed } });
  } else if (job.status === "completed" && allInvoiced) {
    await tx.job.update({ where: { id: jobId }, data: { status: JobStatus.invoiced } });
  }
}

type LockedJob = Awaited<ReturnType<typeof lockJobBilling>>["job"];

/** Billed per visit or period. One that's split into payments follows its payment schedule instead. */
export const billedAsRecurring = (job: { type: string; paymentSchedule: unknown[] }): boolean => job.type === "recurring" && job.paymentSchedule.length === 0;

/**
 * Brings the invoice reminders of a recurring job in line with its dates, its
 * visits and how it's billed. Ones that are done or dismissed stay. A job
 * that's completed is archived ("invoiced") once none are left.
 * `from`: the first day to make reminders for; those before it stay as they are.
 */
async function syncReminders(tx: Tx, job: LockedJob, from = businessDateString()) {
  const today = businessDateString();
  const billing = storedBilling(job.billing);
  const running = !["completed", "invoiced", "closed"].includes(job.status);
  const open = job.invoiceReminders.filter(reminderIsOpen);
  const remove: string[] = [];
  const create: Prisma.JobInvoiceReminderCreateManyInput[] = [];

  // Known beforehand. Once the job is finished there are no more after today.
  const term = jobTerm(storedSchedule(job.visitSchedule), job);
  const days = new Set(running && term ? reminderDays(billing, term).filter((day) => day >= from) : []);
  for (const reminder of job.invoiceReminders.filter((r) => r.kind === "schedule")) {
    const wanted = days.delete(reminder.dueOn);
    const ahead = running ? reminder.dueOn >= from : reminder.dueOn > today;
    if (!wanted && ahead && reminderIsOpen(reminder)) remove.push(reminder.id);
  }
  create.push(...[...days].map((dueOn) => ({ jobId: job.id, kind: "schedule", dueOn })));
  if (!running) remove.push(...open.filter((r) => r.kind === "manual" && r.dueOn > today).map((r) => r.id));

  // After each visit.
  const known = new Set(job.invoiceReminders.map((r) => r.appointmentId));
  const visits = new Map(job.appointments.map((visit) => [visit.id, visit]));
  for (const reminder of open.filter((r) => r.kind === "visit")) {
    const visit = visits.get(reminder.appointmentId!);
    if (visit?.status !== "done" || visitIsBilled(visit)) remove.push(reminder.id);
  }
  if (billing.frequency === "visit") {
    const done = visitsToBill(job.appointments).filter((visit) => !known.has(visit.id));
    create.push(...done.map((visit) => ({ jobId: job.id, kind: "visit", dueOn: today, appointmentId: visit.id })));
  }

  // Once it's closed; also for visits that would otherwise be forgotten.
  const closing = job.invoiceReminders.filter((r) => r.kind === "close");
  if (running) remove.push(...closing.filter(reminderIsOpen).map((r) => r.id));
  else if (job.status === "completed" && closing.length === 0) {
    const unbilled = billing.type === "visit" && visitsToBill(job.appointments).length > 0;
    const others = create.length > 0 || open.some((r) => !remove.includes(r.id));
    const wanted = billing.frequency === "close" ? billing.type === "fixed" || unbilled : billing.frequency !== "needed" && unbilled && !others;
    if (wanted) create.push({ jobId: job.id, kind: "close", dueOn: today });
  }

  await tx.jobInvoiceReminder.deleteMany({ where: { id: { in: remove } } });
  await tx.jobInvoiceReminder.createMany({ data: create });

  const left = open.length - remove.length + create.length;
  if (job.status === "completed" && left === 0) await tx.job.update({ where: { id: job.id }, data: { status: JobStatus.invoiced } });
  if (job.status === "invoiced" && left > 0) await tx.job.update({ where: { id: job.id }, data: { status: JobStatus.completed } });
}

/** After a visit was completed, or isn't any more. Only matters for a recurring job. */
export async function visitsChanged(tx: Tx, jobId: string) {
  const { type } = await tx.job.findUniqueOrThrow({ where: { id: jobId }, select: { type: true } });
  if (type === "recurring") await syncJobBilling(tx, jobId);
}

/** After a job got its dates or another way of billing. `from`: see syncReminders. */
export async function planReminders(tx: Tx, jobId: string, from?: string) {
  const { job } = await lockJobBilling(tx, jobId);
  if (billedAsRecurring(job)) await syncReminders(tx, job, from);
  else await tx.jobInvoiceReminder.deleteMany({ where: { jobId, invoiceId: null } });
}

/** Which reminders an invoice for this job settles. */
export function remindersSettledBy(job: LockedJob, visitIds: string[], chosen: string | null, today = businessDateString()): string[] {
  const open = job.invoiceReminders.filter(reminderIsOpen);
  if (storedBilling(job.billing).type === "visit") {
    // Its visits, and everything that was due by now.
    return open.filter((r) => r.id === chosen || (r.appointmentId ? visitIds.includes(r.appointmentId) : r.dueOn <= today)).map((r) => r.id);
  }
  // A fixed price is for one period: the one it was made from, or the oldest that's due.
  const one = open.find((r) => r.id === chosen) ?? open.find((r) => r.dueOn <= today);
  return one ? [one.id] : [];
}
