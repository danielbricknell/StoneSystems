// Compares what our app works out with what Jobber says. Pure; it uses the
// same functions as the app's own pages.

import { money } from "../money";
import { totalsFor, toNumber, type Pricing } from "../totals";
import { jobListStatus, jobStatusLabel, visitIsLate, visitIsOpen } from "../work-status";
import { businessDateString } from "../time";

type Num = number | { toNumber(): number } | null;
type Line = { lineTotal: Num; taxable: boolean };

/** `cause`: a known reason, so nobody has to look into it. `gap`: known too, but something we still have to build. */
export type Difference = { field: string; theirs: string; ours: string; cause?: string; gap?: string };

export const CAUSES = {
  oldDiscount:
    "Jobber took the discount off the untaxed lines first, its rule for quotes, jobs and older invoices. We share it over all lines, its rule for new invoices.",
  rounding: "Jobber rounds each part of the sales tax (state, county, ...) by itself. We round once.",
  both: "Jobber took the discount off the untaxed lines first, and rounds each part of the sales tax by itself.",
};

export const GAPS = {
  optional: "This quote has optional lines the customer hasn't chosen. Jobber leaves them out of the total; Stone Systems has no optional lines yet, so it counts them.",
  decimals: "Jobber keeps more decimals in a price than Stone Systems does (2).",
  noDate: "Stone Systems can't hold a visit without a date yet.",
};

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const sumOf = (parts: number[]) => parts.reduce((t, p) => t + p, 0);

/**
 * The parts (state, county, ...) of the rate a record was taxed at. A property
 * has today's rate; an older record may have been taxed before a part was added.
 */
export function partsOfRate(rate: number, property: number[], known: number[] = []): number[] {
  if (near(sumOf(property), rate)) return property;
  for (let i = 0; i < property.length; i++) {
    const others = property.filter((_, j) => j !== i);
    if (near(sumOf(others), rate)) return others;
  }
  return near(sumOf(known), rate) ? known : [];
}

const cents = (value: Num) => Math.round(toNumber(value) * 100);
const cash = (inCents: number) => money(inCents / 100);

/** What Jobber's two other habits would make the tax, in cents. */
function otherTaxes(lines: Line[], pricing: Pricing, parts: number[]) {
  const sum = (taxable: boolean) => lines.reduce((t, l) => t + (l.taxable === taxable ? cents(l.lineTotal) : 0), 0);
  const taxed = sum(true);
  const untaxed = sum(false);
  const discount = Math.round(totalsFor(lines, pricing).discount * 100);
  const shared = taxed + untaxed > 0 ? taxed - (discount * taxed) / (taxed + untaxed) : taxed;
  const untaxedFirst = taxed - Math.max(0, discount - Math.max(0, untaxed));
  const rate = toNumber(pricing.taxRate);
  const whole = (n: number) => Math.round(n + 1e-6);
  const once = (base: number) => whole((base * rate) / 100);
  // Only when the parts really make up the rate that was used.
  const usable = parts.length > 1 && near(sumOf(parts), rate);
  const byPart = (base: number) => (usable ? parts.reduce((t, p) => t + whole((base * p) / 100), 0) : once(base));
  return { rounding: byPart(shared), oldDiscount: once(untaxedFirst), both: byPart(untaxedFirst) };
}

export type TheirTotals = { subtotal?: number; discount?: number; tax?: number; total: number };

/** The first figure that's off; the ones that follow from it aren't repeated. */
export function compareTotals(lines: Line[], pricing: Pricing, theirs: TheirTotals, parts: number[] = []): Difference[] {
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
    if (field === "Tax" || field === "Total") {
      // From the total alone: what the tax must have been.
      const theirTax = field === "Tax" ? cents(their) : cents(their) - cents(ours.subtotal) + cents(ours.discount);
      const other = otherTaxes(lines, pricing, parts);
      const cause = (["rounding", "oldDiscount", "both"] as const).find((key) => other[key] === theirTax);
      if (cause) difference.cause = CAUSES[cause];
    }
    return [difference];
  }
  return [];
}

type Visit = { startTime: Date; endTime: Date; status: string };

const JOB_STATUSES = ["late", "today", "upcoming", "action_required", "unscheduled"];

/** Open jobs only: a finished one depends on its invoices, which come later. */
export function compareJobStatus(
  job: { status: string; scheduledStart: Date | null; scheduledEnd: Date | null; appointments: Visit[] },
  theirs: string,
  now = new Date(),
): Difference[] {
  if (job.status === "completed" || job.status === "closed" || job.status === "invoiced") return [];
  const ours = jobListStatus(job, now);
  if (ours === theirs) return [];
  const label = JOB_STATUSES.includes(theirs) ? jobStatusLabel(theirs as typeof ours) : theirs.replaceAll("_", " ");
  return [{ field: "Status", theirs: label, ours: jobStatusLabel(ours) }];
}

const VISIT_LABELS: Record<string, string> = { COMPLETED: "Completed", LATE: "Late", TODAY: "Today", ACTIVE: "Today", UPCOMING: "Upcoming", UNSCHEDULED: "Unscheduled" };

export function compareVisitStatus(visit: Visit, theirs: string, now = new Date()): Difference[] {
  const today = businessDateString(now);
  const ours = !visitIsOpen(visit)
    ? "Completed"
    : visitIsLate(visit, now)
      ? "Late"
      : businessDateString(visit.startTime) <= today
        ? "Today"
        : "Upcoming";
  const their = VISIT_LABELS[theirs] ?? theirs;
  return ours === their ? [] : [{ field: "Status", theirs: their, ours }];
}
