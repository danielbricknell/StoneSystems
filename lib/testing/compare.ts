// Compares what our app works out with what Jobber says. Pure; it uses the
// same functions as the app's own pages.

import { formatHoursMinutes, workedMinutes } from "../hours";
import { invoiceBalance, invoiceDisplayStatus, type InvoiceLike } from "../invoices";
import { money } from "../money";
import { totalsFor, toNumber, type Pricing } from "../totals";
import { REQUEST_LIST_STATUSES, invoiceStatusLabel, jobEndsSoon, jobListStatus, jobStatusLabel, requestListStatus, requestStatusOf, visitIsLate, visitIsOpen, visitIsUnscheduled } from "../work-status";
import { businessDateString } from "../time";

type Num = number | { toNumber(): number } | null;
type Line = { lineTotal: Num; taxable: boolean };

/** `cause`: a known reason, so nobody has to look into it. `gap`: known too, but something we still have to build. `waiting`: for someone to do something elsewhere. */
export type Difference = { field: string; theirs: string; ours: string; cause?: string; gap?: string; waiting?: string };

export const GAPS = {
  decimals: "Jobber keeps more decimals than Stone Systems does (2 for a quantity, 4 for a price).",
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
    return [{ field, theirs: cash(cents(their)), ours: cash(cents(our)) }];
  }
  return [];
}

type Visit = { startTime: Date | null; endTime: Date | null; status: string };

const JOB_STATUSES = ["late", "today", "upcoming", "action_required", "unscheduled", "requires_invoicing", "archived"];

export function compareJobStatus(
  job: { type: string; status: string; scheduledStart: Date | null; scheduledEnd: Date | null; appointments: Visit[]; invoiceReminders?: { dueOn: string }[] },
  theirs: string,
  now = new Date(),
): Difference[] {
  // Jobber may say this instead of what else it is.
  if (theirs === "expiring_within_30_days" && jobEndsSoon(job, now)) return [];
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
const INVOICE_STATUSES: Record<string, string> = { draft: "draft", awaiting_payment: "sent", sent_not_due: "sent", past_due: "overdue", paid: "paid", bad_debt: "bad_debt", voided: "void" };

/** What was paid and the status. The amounts themselves are compareTotals' business. */
export function compareInvoice(invoice: InvoiceLike, theirs: TheirInvoice, today = businessDateString()): Difference[] {
  // Neither expects the rest any more; Jobber may still show what it was.
  if (theirs.invoiceStatus === "bad_debt" && invoice.status === "bad_debt") return [];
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

export function compareRequestStatus(request: Parameters<typeof requestListStatus>[0], theirs: string, now = new Date()): Difference[] {
  const ours = requestListStatus(request, now);
  if (ours === (theirs === "completed" ? "assessment_completed" : theirs)) return [];
  const words = theirs.replaceAll("_", " ");
  const their = REQUEST_LIST_STATUSES.find((s) => s.value === theirs)?.label ?? words[0]!.toUpperCase() + words.slice(1);
  return [{ field: "Status", theirs: their, ours: requestStatusOf(ours).label }];
}

/** `seconds`: how long Jobber says it was. */
export function compareHours(entry: { clockIn: Date; clockOut: Date | null; breakMinutes: number | null }, seconds: number): Difference[] {
  const theirs = Math.round(seconds / 60);
  const ours = workedMinutes(entry);
  return theirs === ours ? [] : [{ field: "Hours", theirs: formatHoursMinutes(theirs), ours: formatHoursMinutes(ours) }];
}

// ---- The real QuickBooks -------------------------------------------------------------

type Real = { DocNumber?: string; TxnDate?: string; TotalAmt: number; Balance: number; PrivateNote?: string };

/** QuickBooks keeps a voided invoice, with nothing on it and this note. */
export const isVoided = (theirs: Real) => theirs.TotalAmt === 0 && /^voided/i.test(theirs.PrivateNote?.trim() ?? "");

/** Our invoice ids with QuickBooks' invoice of the same number. QuickBooks may have several: then the same total, else the latest. */
export function matchByNumber<T extends Real>(ours: { id: string; number: number; total: Num }[], theirs: T[]): Map<string, T> {
  const byNumber = new Map<string, T[]>();
  for (const t of theirs) if (t.DocNumber) byNumber.set(t.DocNumber.trim(), [...(byNumber.get(t.DocNumber.trim()) ?? []), t]);
  const matched = new Map<string, T>();
  for (const o of ours) {
    const latest = (byNumber.get(String(o.number)) ?? []).sort((a, b) => (b.TxnDate ?? "").localeCompare(a.TxnDate ?? ""));
    const match = latest.find((t) => cents(t.TotalAmt) === cents(o.total)) ?? latest[0];
    if (match) matched.set(o.id, match);
  }
  return matched;
}

/**
 * QuickBooks' payments for an invoice that aren't here yet, by id. `have` is what
 * is here from elsewhere: a payment of the same amount is the same payment. If
 * those don't fit together, none, so nothing is counted twice.
 */
export function paymentsToBring(have: number[], theirs: { id: string; amount: number }[]): string[] {
  const left = have.map((amount) => cents(amount));
  const missing = theirs.filter((t) => {
    const i = left.indexOf(cents(t.amount));
    if (i < 0) return cents(t.amount) > 0;
    left.splice(i, 1);
    return false;
  });
  return left.length === 0 ? missing.map((t) => t.id) : [];
}

export const NOT_IN_QUICKBOOKS = "Not in QuickBooks";

/** Our invoice against the real QuickBooks' one; undefined if it has none with that number. */
export function compareQuickBooks(invoice: InvoiceLike, theirs: Real | undefined, today = businessDateString()): Difference[] {
  if (invoice.status === "draft") return [];
  const label = invoiceStatusLabel(invoiceDisplayStatus(invoice, today));
  if (!theirs) return invoice.status === "void" ? [] : [{ field: NOT_IN_QUICKBOOKS, theirs: "Not found", ours: label }];
  const voided = isVoided(theirs);
  if (voided || invoice.status === "void") return voided === (invoice.status === "void") ? [] : [{ field: "Status", theirs: voided ? "Void" : "Not void", ours: label }];
  const total = cents(invoice.total);
  const their = cents(theirs.TotalAmt);
  const found: Difference[] = their === total ? [] : [{ field: "Total", theirs: cash(their), ours: cash(total) }];
  const paid = total - cents(invoiceBalance(invoice));
  const theirPaid = their - cents(theirs.Balance);
  // Both paid in full: the total says it all.
  if (paid !== theirPaid && !(paid === total && theirPaid === their)) found.push({ field: "Paid", theirs: cash(theirPaid), ours: cash(paid) });
  return found;
}
