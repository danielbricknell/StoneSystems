// How a recurring job is billed, as on Jobber's job form: per visit or a fixed
// price, and how often there's a reminder to invoice it. No database.

import { RECURRENCE_LIMITS, REPEAT_UNITS, describeRepeat, visitDays, type VisitSchedule } from "./recurrence";
import { addCalendarDays, addCalendarMonths, businessDateString, isDateString } from "./time";
import { lineAmount, toNumber, totalsFor, type Pricing } from "./totals";

export const BILLING_TYPES = [
  { value: "visit", label: "Visit based", about: "Visits will be listed as a billable item and grouped on one invoice." },
  { value: "fixed", label: "Fixed price", about: "Each invoice is for a set amount." },
] as const;
export type BillingType = (typeof BILLING_TYPES)[number]["value"];

export const BILLING_FREQUENCIES = [
  { value: "month_end", label: "Monthly on the last day of the month" },
  { value: "visit", label: "After each visit is completed" },
  { value: "needed", label: "As needed - no reminders" },
  { value: "close", label: "Once when the job is closed" },
  { value: "custom", label: "Custom schedule" },
] as const;
export type BillingFrequency = (typeof BILLING_FREQUENCIES)[number]["value"];

export type JobBilling = {
  type: BillingType;
  frequency: BillingFrequency;
  repeat: NonNullable<VisitSchedule["repeat"]> | null; // only for "custom"
};
/** The first and last day of the job. */
export type Term = { start: string; last: string };

const oneOf = <T extends string>(options: readonly { value: T }[], value: unknown): T | null => options.find((o) => o.value === value)?.value ?? null;

/** Billing from the form or the database, or null when it isn't complete. */
export function readBilling(raw: unknown): JobBilling | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const type = oneOf(BILLING_TYPES, input.type);
  const frequency = oneOf(BILLING_FREQUENCIES, input.frequency);
  if (!type || !frequency) return null;
  if (frequency !== "custom") return { type, frequency, repeat: null };
  const { every, unit, weekdays } = input.repeat ?? {};
  if (!Number.isInteger(every) || every < 1 || every > RECURRENCE_LIMITS.every || !REPEAT_UNITS.includes(unit)) return null;
  const days = unit === "week" && Array.isArray(weekdays) ? [...new Set<number>(weekdays)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  return { type, frequency, repeat: { every, unit, weekdays: days.sort((a, b) => a - b) } };
}

/** What's stored on a job. One from before this could be chosen is billed per visit, without reminders. */
export const storedBilling = (raw: unknown): JobBilling => readBilling(raw) ?? { type: "visit", frequency: "needed", repeat: null };

/** The days to invoice on that are known beforehand. */
export function reminderDays({ frequency, repeat }: Pick<JobBilling, "frequency" | "repeat">, { start, last }: Term): string[] {
  if (frequency === "custom" && repeat) return visitDays({ start, last, repeat }, RECURRENCE_LIMITS.visits);
  if (frequency !== "month_end") return [];
  // As in Jobber also for the month the job ends in, though that's after its last day.
  const days: string[] = [];
  for (let month = `${start.slice(0, 7)}-01`; month <= last && days.length < RECURRENCE_LIMITS.visits; month = addCalendarMonths(month, 1)) {
    days.push(addCalendarDays(addCalendarMonths(month, 1), -1));
  }
  return days;
}

export function describeFrequency({ frequency, repeat }: JobBilling, start: string): string {
  if (frequency === "custom" && repeat) return describeRepeat({ start, repeat });
  return BILLING_FREQUENCIES.find((f) => f.value === frequency)!.label;
}

/** The job's first and last day, from its schedule or else its dates. */
export function jobTerm(schedule: VisitSchedule | null, job: { scheduledStart: Date | null; scheduledEnd: Date | null }): Term | null {
  if (schedule) return { start: schedule.start, last: schedule.last };
  if (!job.scheduledStart) return null;
  return { start: businessDateString(job.scheduledStart), last: businessDateString(job.scheduledEnd ?? job.scheduledStart) };
}

// ---- Reminders ---------------------------------------------------------------------

/** Total, first and last invoice, as shown while choosing; null when that isn't known beforehand. */
export function invoicePlan(billing: JobBilling, term: Term | null): { count: number; first: string; last: string } | null {
  const days = term ? reminderDays(billing, term) : [];
  return days.length > 0 ? { count: days.length, first: days[0]!, last: days.at(-1)! } : null;
}

type ReminderLike = { dismissedAt: Date | null; invoice: { status: string } | null };

/** Still to do: not dismissed, and not on an invoice (or only on a void one). */
export const reminderIsOpen = (reminder: ReminderLike): boolean => !reminder.dismissedAt && (!reminder.invoice || reminder.invoice.status === "void");

/** What to load to know whether a job requires invoicing (jobListStatus). */
export const OPEN_REMINDERS = {
  where: { dismissedAt: null, OR: [{ invoiceId: null }, { invoice: { status: "void" as const } }] },
  select: { dueOn: true },
};

export const isReminderDay = (value: unknown): value is string => typeof value === "string" && isDateString(value);

// ---- The invoice ---------------------------------------------------------------------

type VisitLike = { status: string; invoices: { status: string }[] };

export const visitIsBilled = (visit: Pick<VisitLike, "invoices">): boolean => visit.invoices.some((invoice) => invoice.status !== "void");

/** Completed and not on an invoice yet. */
export const visitsToBill = <V extends VisitLike>(visits: V[]): V[] => visits.filter((visit) => visit.status === "done" && !visitIsBilled(visit));

/**
 * The job's lines once for each visit, and its price for that many visits. The
 * price of the job is the price of one visit, so an amount off counts each time.
 */
export function perVisit<L extends { quantity: unknown }, P extends Pricing>(lines: L[], pricing: P, days: (string | null)[]) {
  return {
    lines: days.flatMap((serviceDate) => lines.map((line) => ({ ...line, serviceDate }))),
    pricing: {
      ...pricing,
      discountValue: pricing.discountType === "amount" ? lineAmount(days.length, toNumber(pricing.discountValue)) : pricing.discountValue,
      taxAmount: null, // that of one visit
    },
  };
}

/** What an invoice for this many visits comes to. */
export function visitsTotal(lines: (Parameters<typeof totalsFor>[0][number] & { quantity: unknown })[], pricing: Pricing, visits: number): number {
  const all = perVisit(lines, pricing, Array<null>(visits).fill(null));
  return totalsFor(all.lines, { ...all.pricing, sharedDiscount: true }).total;
}
