// Compares what our app works out with what Jobber says. Pure; it uses the
// same functions as the app's own pages.

import { formatHoursMinutes, workedMinutes } from "../hours";
import { invoiceBalance, invoiceDisplayStatus, type InvoiceLike } from "../invoices";
import { money } from "../money";
import { totalsFor, toNumber, type Pricing } from "../totals";
import { invoiceStatusLabel, jobListStatus, jobStatusLabel, visitIsLate, visitIsOpen, visitIsUnscheduled } from "../work-status";
import { businessDateString } from "../time";

type Num = number | { toNumber(): number } | null;
type Line = { lineTotal: Num; taxable: boolean };

/** `cause`: a known reason, so nobody has to look into it. `gap`: known too, but something we still have to build. */
export type Difference = { field: string; theirs: string; ours: string; cause?: string; gap?: string };

export const CAUSES = {
  jobberSum: "Jobber's own figures don't add up: its subtotal, less the discount, plus the tax isn't its total. Ours is.",
};

export const GAPS = {
  decimals: "Jobber keeps more decimals than Stone Systems does (2 for a quantity, 4 for a price).",
  badDebt: "Stone Systems has no \"bad debt\" yet: the invoice stays owed.",
};

const cents = (value: Num) => Math.round(toNumber(value) * 100);
const cash = (inCents: number) => money(inCents / 100);

export type TheirTotals = { subtotal?: number; discount?: number; tax?: number; total: number };

/** The first figure that's off; the ones that follow from it aren't repeated. */
export function compareTotals(lines: Line[], pricing: Pricing, theirs: TheirTotals): Difference[] {
  const ours = totalsFor(lines, pricing);
  const pairs = [
    ["Subtotal", theirs.subtotal, ours.subtotal],
    ["Discount", theirs.discount, ours.discount],
    ["Tax", theirs.tax, ours.tax],
    ["Total", theirs.total, ours.total],
  ] as const;
  for (const [field, their, our] of pairs) {
    if (their === undefined || cents(their) === cents(our)) continue;
    const difference: Difference = { field, theirs: cash(cents(their)), ours: cash(cents(our)) };
    // Everything that makes up the total is the same, so it's their sum.
    if (field === "Total" && theirs.subtotal !== undefined && theirs.discount !== undefined && theirs.tax !== undefined) {
      difference.cause = CAUSES.jobberSum;
    }
    return [difference];
  }
  return [];
}

type Visit = { startTime: Date | null; endTime: Date | null; status: string };

const JOB_STATUSES = ["late", "today", "upcoming", "action_required", "unscheduled", "requires_invoicing", "archived"];

export function compareJobStatus(
  job: { status: string; scheduledStart: Date | null; scheduledEnd: Date | null; appointments: Visit[] },
  theirs: string,
  now = new Date(),
): Difference[] {
  const ours = jobListStatus(job, now);
  if (ours === (theirs === "active" ? "ongoing" : theirs)) return [];
  const label = JOB_STATUSES.includes(theirs) ? jobStatusLabel(theirs as typeof ours) : theirs.replaceAll("_", " ");
  return [{ field: "Status", theirs: label, ours: jobStatusLabel(ours) }];
}

const VISIT_LABELS: Record<string, string> = { COMPLETED: "Completed", LATE: "Late", TODAY: "Today", ACTIVE: "Today", UPCOMING: "Upcoming", UNSCHEDULED: "Unscheduled" };

export function compareVisitStatus(visit: Visit, theirs: string, now = new Date()): Difference[] {
  const today = businessDateString(now);
  const ours = !visitIsOpen(visit)
    ? "Completed"
    : visitIsUnscheduled(visit)
      ? "Unscheduled"
      : visitIsLate(visit, now)
        ? "Late"
        : businessDateString(visit.startTime!) <= today
          ? "Today"
          : "Upcoming";
  const their = VISIT_LABELS[theirs] ?? theirs;
  return ours === their ? [] : [{ field: "Status", theirs: their, ours }];
}

// ---- Invoices and hours -------------------------------------------------------------

export type TheirInvoice = { invoiceStatus: string; amounts: { invoiceBalance: number; total: number } };

/** Jobber has two names for sent and not due yet. */
const INVOICE_STATUSES: Record<string, string> = { draft: "draft", awaiting_payment: "sent", sent_not_due: "sent", past_due: "overdue", paid: "paid", voided: "void" };

/** What was paid and the status. The amounts themselves are compareTotals' business. */
export function compareInvoice(invoice: InvoiceLike, theirs: TheirInvoice, today = businessDateString()): Difference[] {
  if (theirs.invoiceStatus === "bad_debt") return [{ field: "Status", theirs: "Bad debt", ours: invoiceStatusLabel(invoiceDisplayStatus(invoice, today)), gap: GAPS.badDebt }];
  const balance = invoiceBalance(invoice);
  if (invoice.status !== "void" && theirs.invoiceStatus !== "voided") {
    // Marked as paid without a payment: Jobber leaves the amount open, here it counts as paid in full.
    if (theirs.invoiceStatus === "paid" && invoice.status === "paid" && invoice.payments.length === 0) return [];
    // A different total moves the balance too, so compare what's been paid.
    const theirPaid = cents(theirs.amounts.total) - cents(theirs.amounts.invoiceBalance);
    if (theirPaid !== cents(invoice.total) - cents(balance)) {
      return [{ field: "Balance", theirs: cash(cents(theirs.amounts.invoiceBalance)), ours: cash(cents(balance)) }];
    }
  }
  const ours = invoiceDisplayStatus(invoice, today);
  const their = INVOICE_STATUSES[theirs.invoiceStatus] ?? theirs.invoiceStatus;
  return ours === their ? [] : [{ field: "Status", theirs: invoiceStatusLabel(their), ours: invoiceStatusLabel(ours) }];
}

/** `seconds`: how long Jobber says it was. */
export function compareHours(entry: { clockIn: Date; clockOut: Date | null; breakMinutes: number | null }, seconds: number): Difference[] {
  const theirs = Math.round(seconds / 60);
  const ours = workedMinutes(entry);
  return theirs === ours ? [] : [{ field: "Hours", theirs: formatHoursMinutes(theirs), ours: formatHoursMinutes(ours) }];
}
