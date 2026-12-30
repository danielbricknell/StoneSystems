// What's been paid and is still owed on an invoice, and the status to show.
// Worked out from its payments and due date, never stored.

import { businessDateString } from "./time";
import { toNumber, totalsFor, type Pricing } from "./totals";

type Num = number | { toNumber(): number } | null;
export type InvoiceLike = {
  status: string;
  total: Num;
  dueDate: string | null;
  payments: { amount: Num }[];
};

const round = (n: number) => Math.round(n * 100) / 100;

/** Invoices marked paid before payments were recorded count as paid in full. */
export function invoicePaid(invoice: InvoiceLike): number {
  if (invoice.status === "void") return 0;
  if (invoice.status === "paid" && invoice.payments.length === 0) return toNumber(invoice.total);
  return round(invoice.payments.reduce((sum, payment) => sum + toNumber(payment.amount), 0));
}

/** Nothing is expected any more on a void invoice or one written off as bad debt. */
export function invoiceBalance(invoice: InvoiceLike): number {
  return invoice.status === "void" || invoice.status === "bad_debt" ? 0 : round(toNumber(invoice.total) - invoicePaid(invoice));
}

export type InvoiceDisplayStatus = "draft" | "sent" | "overdue" | "paid" | "bad_debt" | "void";

/** "overdue" comes from the due date; older invoices without one keep what was set by hand. */
export function invoiceDisplayStatus(invoice: InvoiceLike, today = businessDateString()): InvoiceDisplayStatus {
  if (invoice.status !== "sent" && invoice.status !== "overdue") return invoice.status as InvoiceDisplayStatus;
  if (!invoice.dueDate) return invoice.status;
  return invoice.dueDate < today ? "overdue" : "sent";
}

/** Sent and not paid off yet: what counts towards a customer's balance. */
export function invoiceIsOwed(invoice: InvoiceLike): boolean {
  return invoice.status === "sent" || invoice.status === "overdue";
}

/** "Net 30", "Due on receipt" or "—". */
export function termsLabel(days: number | null): string {
  return days === null ? "—" : days === 0 ? "Due on receipt" : `Net ${days}`;
}

/** What it's called: its own subject, else its job's title. */
export const invoiceTitle = (invoice: { subject: string | null; jobs: { title: string }[] }): string =>
  invoice.subject ?? invoice.jobs[0]?.title ?? "Invoice";

type BilledLine = { lineTotal: number | { toNumber(): number }; taxable: boolean };

/**
 * The lines, discount and tax of one invoice for several jobs, or null when it
 * can't add up to an invoice each: an invoice has one tax rate and one
 * discount, which comes off every line.
 */
export function combineJobs<L extends BilledLine>(jobs: (Pricing & { lineItems: L[] })[]) {
  const pricing = ({ discountType, discountValue, taxName, taxRate, taxParts }: Pricing) => ({
    discountType,
    discountValue: discountType ? toNumber(discountValue) : null,
    taxName,
    taxRate: taxName ? toNumber(taxRate) : null,
    taxParts: taxName ? (taxParts ?? []).map(toNumber) : [],
    sharedDiscount: true, // Jobber's rule for a whole invoice; it can come to less tax than the job
  });
  if (jobs.length === 1) return { lines: jobs[0]!.lineItems, pricing: pricing(jobs[0]!) };
  const rateOf = (job: Pricing) => toNumber(job.taxRate);
  const taxed = jobs.filter((job) => rateOf(job) > 0 && job.lineItems.some((line) => line.taxable));
  if (new Set(taxed.map(rateOf)).size > 1) return null;
  // A job without tax stays without it next to one that has it.
  const lines = jobs.flatMap((job) => job.lineItems.map((line) => ({ ...line, taxable: line.taxable && rateOf(job) > 0 })));

  const [first] = jobs;
  const samePercent = jobs.every((job) => job.discountType === "percent" && toNumber(job.discountValue) === toNumber(first!.discountValue));
  const amount = round(jobs.reduce((sum, job) => sum + totalsFor(job.lineItems, job).discount, 0));
  const discount = samePercent
    ? { discountType: "percent" as const, discountValue: first!.discountValue }
    : { discountType: amount > 0 ? ("amount" as const) : null, discountValue: amount > 0 ? amount : null };
  const combined = pricing({ ...discount, taxName: taxed[0]?.taxName ?? null, taxRate: taxed[0]?.taxRate, taxParts: taxed[0]?.taxParts });
  const apart = jobs.reduce((sum, job) => sum + totalsFor(job.lineItems, pricing(job)).total, 0);
  // Rounding each part of the tax for each job by itself can differ by a cent each time.
  const roundings = jobs.length * Math.max(combined.taxParts.length, 1);
  if (Math.round(Math.abs(totalsFor(lines, combined).total - apart) * 100) > roundings) return null;
  return { lines, pricing: combined };
}
