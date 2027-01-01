// The sums behind the reports, after Jobber's help pages:
// https://help.getjobber.com/en/articles/taxation-report
// https://help.getjobber.com/en/articles/team-productivity-report
// No database here, so they can be tested by themselves.

import { calendarDaysBetween } from "../time";
import { netOfDiscount, toNumber, totalsFor, type Pricing } from "../totals";

type Num = number | { toNumber(): number } | null;

const round = (n: number) => Math.round(n * 100) / 100;

// ---- How late, or how soon -----------------------------------------------------

export const AGE_GROUPS = [
  { value: "under30", label: "Overdue by less than 30 days" },
  { value: "30to60", label: "Overdue by 30 to 60 days" },
  { value: "60to90", label: "Overdue by 60 to 90 days" },
  { value: "over90", label: "Overdue by more than 90 days" },
] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number]["value"];

export const ageGroup = (daysLate: number): AgeGroup =>
  daysLate < 30 ? "under30" : daysLate < 60 ? "30to60" : daysLate <= 90 ? "60to90" : "over90";

/** "27 days", "about 2 months", "9 months": how Jobber puts it. */
export function lateBy(days: number): string {
  if (days < 30) return days === 1 ? "1 day" : `${days} days`;
  const months = Math.round(days / 30);
  return `${days < 60 ? "about " : ""}${months} ${months === 1 ? "month" : "months"}`;
}

export const DUE_GROUPS = [
  { value: "late", label: "Late invoices" },
  { value: "today", label: "Due today" },
  { value: "within7", label: "Due in less than 7 days" },
  { value: "7to30", label: "Due in 7 to 30 days" },
  { value: "over30", label: "Due in more than 30 days" },
] as const;
export type DueGroup = (typeof DUE_GROUPS)[number]["value"];

export function dueGroup(dueDate: string, today: string): DueGroup {
  const days = calendarDaysBetween(today, dueDate);
  return days < 0 ? "late" : days === 0 ? "today" : days <= 7 ? "within7" : days <= 30 ? "7to30" : "over30";
}

// ---- Tax -----------------------------------------------------------------------

export type TaxedInvoice = Pricing & {
  lineItems: { lineTotal: Num; taxable: boolean }[];
  payments: { id?: string; amount: Num; paidOn: string }[];
};
/** Together these are the whole amount. */
export type TaxSplit = { taxable: number; tax: number; nonTaxable: number };

/** What was taxed on an invoice, the tax, and the rest. */
export function taxOf(invoice: TaxedInvoice): TaxSplit & { total: number } {
  const { tax, total } = totalsFor(invoice.lineItems, invoice);
  const taxable = round(invoice.taxName || tax ? netOfDiscount(invoice.lineItems, invoice).taxed / 100 : 0);
  return { taxable, tax, nonTaxable: round(total - taxable - tax), total };
}

/**
 * The same for each payment made on an invoice. A payment pays every part of
 * the invoice alike; what's paid above its total isn't taxed. Worked from the
 * running total, so the payments of an invoice paid in full come to exactly
 * its tax.
 */
export function taxOfPayments(invoice: TaxedInvoice): (TaxSplit & { id?: string; paidOn: string; amount: number })[] {
  const { taxable, tax, total } = taxOf(invoice);
  const within = (paid: number) => Math.min(Math.max(paid, 0), Math.max(total, 0));
  const share = (of: number, paid: number) => (total > 0 ? round((of * within(paid)) / total) : 0);
  let paid = 0;
  return [...invoice.payments]
    .sort((a, b) => a.paidOn.localeCompare(b.paidOn))
    .map(({ id, paidOn, amount: value }) => {
      const amount = toNumber(value);
      const before = paid;
      paid = round(paid + amount);
      const part = { taxable: round(share(taxable, paid) - share(taxable, before)), tax: round(share(tax, paid) - share(tax, before)) };
      return { id, paidOn, amount, ...part, nonTaxable: round(amount - part.taxable - part.tax) };
    });
}

// ---- Team productivity ----------------------------------------------------------

/** Shares revenue by the time each person tracked, or equally when nobody did. Not rounded: round each person's sum. */
export function shareRevenue(revenue: number, people: string[], minutes: Map<string, number>): Map<string, number> {
  const shares = new Map<string, number>();
  const everyone = [...new Set(people)];
  const tracked = everyone.reduce((sum, id) => sum + (minutes.get(id) ?? 0), 0);
  for (const id of everyone) shares.set(id, tracked > 0 ? (revenue * (minutes.get(id) ?? 0)) / tracked : revenue / everyone.length);
  return shares;
}

type Visit = { start: Date; day: string; lastDay: string; team: string[] };

/** The visit time was tracked on: one of that person's on the day, the nearest when there are several. */
export function visitOf<V extends Visit>(visits: V[], entry: { userId: string; clockIn: Date; day: string }): V | undefined {
  const away = (visit: V) => Math.abs(visit.start.getTime() - entry.clockIn.getTime());
  return visits
    .filter((visit) => visit.team.includes(entry.userId) && visit.day <= entry.day && entry.day <= visit.lastDay)
    .sort((a, b) => away(a) - away(b))[0];
}

/** Revenue for an hour, or nothing to show without revenue or hours. */
export const perHour = (revenue: number, minutes: number): number | null => (revenue !== 0 && minutes > 0 ? round(revenue / (minutes / 60)) : null);
