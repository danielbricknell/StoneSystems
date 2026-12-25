// Keeps a job's status in step with its invoices. Server-only.

import { JobStatus, Prisma } from "@prisma/client";
import { scheduleState } from "./payment-schedule";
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
 * A job billed in parts is archived ("invoiced") once it's completed and all
 * of it is invoiced; until then a completed one still requires invoicing. Any
 * job requires invoicing again when its invoice is voided or deleted.
 */
export async function syncJobBilling(tx: Tx, jobId: string) {
  const { job, state } = await lockJobBilling(tx, jobId);
  const scheduled = state.rows.length > 0;
  const allInvoiced = scheduled ? state.openCount === 0 && state.remaining <= 0 : job.invoices.length > 0;
  if (job.status === "invoiced" && !allInvoiced) {
    await tx.job.update({ where: { id: jobId }, data: { status: JobStatus.completed } });
  } else if (job.status === "completed" && scheduled && allInvoiced) {
    await tx.job.update({ where: { id: jobId }, data: { status: JobStatus.invoiced } });
  }
}
