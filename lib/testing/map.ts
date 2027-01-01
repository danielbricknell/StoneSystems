// Turns Jobber's records into ours. Pure: no database, no network. Only facts
// are taken over (lines, prices, times, who); line totals, tax, totals and
// statuses are left for the app to work out, so they can be compared.

import { NO_TERMS, TERMS_ENDS, dueDateFor, inDays, type Terms } from "../payment-terms";
import type { JobBilling } from "../recurring-billing";
import { NO_DATE } from "../visits";
import { startOfBusinessDay, businessDateString, addCalendarDays, toBusinessDateTimeInput } from "../time";
import { lineAmount, totalsFor, type Pricing } from "../totals";
import { BREAK, GENERAL } from "../time-work";
import { REPEAT_UNITS, storedSchedule, type VisitSchedule } from "../recurrence";

export type JobberLine = {
  name: string;
  description: string;
  quantity: number;
  unitPrice: number;
  unitCost?: number | null; // not on an invoice
  taxable: boolean;
  // Quotes only. Jobber: "is it recommended or has it been selected by the client?"
  optional?: boolean;
  recommended?: boolean | null;
};
type Rate = { name: string; tax: number };
export type JobberPricing = {
  discount: { rate: number; type: "Percent" | "Unit" } | null;
  taxDetails: { totalTaxRate: Rate } | null;
  property?: { id: string; taxRate: { tax: number; components: { tax: number }[] | null } | null } | null;
};
type Ref = { id: string } | null;
type Address = { street1?: string | null; street2?: string | null; city?: string | null; province?: string | null; postalCode?: string | null } | null;

export type JobberUser = { id: string; name: { full: string }; email: { raw: string }; phone: { friendly: string | null } | null; status: string };
export type JobberClient = {
  id: string; name: string; phone: string | null; email: string | null; createdAt: string; jobberWebUri: string; billingAddress: Address; isArchived: boolean;
  contacts: { nodes: { name: string | null; role: string | null; isBillingContact: boolean; phones: { nodes: { friendly: string }[] }; emails: { nodes: { address: string }[] } }[] };
};
export type JobberTaxRate = { id: string; name: string; tax: number; default: boolean; components: { tax: number }[] | null };
export type JobberProperty = { id: string; name: string | null; jobberWebUri: string; client: Ref; address: Address; taxRate: JobberTaxRate | null };
export type JobberRequest = {
  id: string; title: string | null; requestStatus: string; source: string; createdAt: string; jobberWebUri: string; client: Ref; property: Ref;
  contactName: string | null; email: string | null; phone: string | null;
  assessment: {
    id: string; allDay: boolean; startAt: string | null; endAt: string | null; instructions: string | null; isComplete: boolean; completedAt: string | null;
    assignedUsers?: { nodes: { id: string }[] } | null;
  } | null;
};
export type JobberQuote = JobberPricing & {
  id: string; quoteNumber: string; title: string | null; message: string | null; quoteStatus: string; sentAt: string | null; createdAt: string;
  jobberWebUri: string; client: Ref; request: Ref; salesperson: Ref; lineItems: { nodes: JobberLine[] };
  amounts: { subtotal: number; discountAmount: number; taxAmount: number; total: number; depositAmount: number };
};
export type JobberJob = {
  id: string; jobNumber: number; title: string | null; instructions: string | null; jobStatus: string; jobType: string; billingType: string;
  startAt: string | null; endAt: string | null; completedAt: string | null; createdAt: string; jobberWebUri: string; total: number;
  client: Ref; quote: Ref; request: Ref; visitSchedule?: JobberSchedule | null; lineItems: { nodes: JobberLine[] };
  taxDetails: { totalTaxAmount: number; totalTaxRate: Rate } | null; property: JobberPricing["property"];
  invoiceSchedule?: { billingFrequency: string; recurrenceSchedule: { calendarRule: string | null } | null } | null;
};
export type JobberSchedule = {
  startDate: string | null; startTime: string | null; endDate: string | null; endTime: string | null; recurrenceSchedule: { calendarRule: string | null } | null;
};
export type JobberVisit = {
  id: string; allDay: boolean; startAt: string | null; endAt: string | null; isComplete: boolean; visitStatus: string; instructions: string | null;
  createdAt: string; job: { id: string; jobNumber: number }; assignedUsers: { nodes: { id: string }[] } | null;
  invoice?: { id: string } | null;
};

export type JobberPayment = { id: string; amount: number; entryDate: string; adjustmentType: string };
type People = { id: string; name: { full: string } } | null;
type JobRef = { id: string; jobNumber: number };
export type JobberInvoice = Pick<JobberPricing, "discount" | "taxDetails"> & {
  id: string; invoiceNumber: string; subject: string | null; message: string | null; invoiceStatus: string; issuedDate: string | null; dueDate: string | null; invoiceNet?: number | null;
  createdAt: string; jobberWebUri: string; client: Ref; taxRate: NonNullable<JobberPricing["property"]>["taxRate"];
  properties: { nodes: { id: string }[] };
  jobs: { nodes: JobRef[] }; archivedJobs: { nodes: JobRef[] }; lineItems: { nodes: JobberLine[] }; paymentRecords: { nodes: JobberPayment[] };
  amounts: { subtotal: number; discountAmount: number; taxAmount: number; total: number; invoiceBalance: number };
};
export type JobberTime = {
  id: string; startAt: string; endAt: string | null; finalDuration: number; ticking: boolean; label: string | null; timeSheetCategory: string | null;
  note: string | null; labourRate: number | null; approved: boolean; createdAt: string; user: People; approvedBy: Ref; job: JobRef | null;
  /** What was timed: only an assessment comes with its id. Missing when Jobber doesn't say. */
  targetItem?: { __typename: string; id?: string } | null;
};
export type JobberExpense = {
  id: string; title: string; description: string | null; date: string; total: number | null; createdAt: string; enteredBy: Ref; reimbursableTo: Ref; linkedJob: JobRef | null;
};

const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function addressText(address: Address): string | null {
  if (!address) return null;
  const { street1, street2, city, province, postalCode } = address;
  const region = [province, postalCode].map((s) => s?.trim()).filter(Boolean).join(" ");
  return [street1, street2, city, region].map((s) => s?.trim()).filter(Boolean).join(", ") || null;
}

export function mapLine(line: JobberLine) {
  const name = line.name.trim();
  const text = line.description.trim();
  return {
    description: name && text ? `${name}: ${text}` : name || text || "(no name)",
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    lineTotal: lineAmount(line.quantity, line.unitPrice), // as the app does it
    taxable: line.taxable,
    unitCost: line.unitCost ?? null,
  };
}

/** A quote's line: also whether the customer can leave it out, and whether it's in. */
export const mapQuoteLine = (line: JobberLine) => ({
  ...mapLine(line),
  optional: Boolean(line.optional),
  selected: !line.optional || Boolean(line.recommended),
});

/** What we'd have to round: we keep 4 decimals of a price and 2 of a quantity (4 on an invoice). */
export function roundedLines(lines: JobberLine[], quantityDecimals = 2): string[] {
  const more = (n: number, decimals: number) => Math.abs(n - Number(n.toFixed(decimals))) > 1e-7;
  return lines.filter((l) => more(l.quantity, quantityDecimals) || more(l.unitPrice, 4)).map((l) => `${l.name}: ${l.quantity} x ${l.unitPrice}`);
}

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

export function mapPricing(p: Pick<JobberPricing, "discount" | "taxDetails">, parts: number[] = []) {
  const discount = p.discount && p.discount.rate > 0 ? p.discount : null;
  const rate = p.taxDetails?.totalTaxRate;
  const taxed = Boolean(rate && rate.tax > 0);
  return {
    discountType: discount ? (discount.type === "Percent" ? ("percent" as const) : ("amount" as const)) : null,
    discountValue: discount ? discount.rate : null,
    taxName: taxed ? rate!.name || "Tax" : null,
    taxRate: taxed ? rate!.tax : null,
    taxParts: taxed ? parts : [],
  };
}

/** Which of its two discount rules Jobber used on an invoice; without a sign of the old one, the new one. */
export function sharesDiscount(lines: { lineTotal: number; taxable: boolean }[], pricing: Pricing, tax: number): boolean {
  const made = (sharedDiscount: boolean) => Math.round(totalsFor(lines, { ...pricing, sharedDiscount }).tax * 100) === Math.round(tax * 100);
  return made(true) || !made(false);
}

type QuoteDiscount = { discountType: "percent" | "amount" | null; discountValue: { toNumber(): number } | number | null } | null;

/** Jobber doesn't give a job's discount, only what's left after it. The quote's, if that's what it comes to. */
export function jobDiscount(lines: { lineTotal: number; taxable: boolean }[], job: Pick<JobberJob, "total" | "taxDetails">, quote: QuoteDiscount) {
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const off = cents(subtotal + (job.taxDetails?.totalTaxAmount ?? 0) - job.total);
  if (off <= 0) return { discountType: null, discountValue: null };
  if (quote?.discountType) {
    const same = totalsFor(lines, { discountType: quote.discountType, discountValue: quote.discountValue, taxName: null, taxRate: null }).discount;
    if (Math.abs(same - off) < 0.005) return { discountType: quote.discountType, discountValue: Number(quote.discountValue) };
  }
  return { discountType: "amount" as const, discountValue: off };
}

const QUOTE_STATUS: Record<string, "draft" | "sent" | "changes_requested" | "accepted" | "expired" | "converted"> = {
  draft: "draft",
  awaiting_response: "sent",
  changes_requested: "changes_requested",
  approved: "accepted",
  converted: "converted",
  archived: "expired",
};
export const quoteStatus = (status: string) => QUOTE_STATUS[status] ?? "draft";

/** Those about an assessment follow from the assessment itself. */
export const requestStatus = (status: string): "new" | "converted" | "archived" => (status === "converted" || status === "archived" ? status : "new");

export const jobType = (type: string): "one_off" | "recurring" => (type === "RECURRING" ? "recurring" : "one_off");

const RULE_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** One of Jobber's rules for repeating, or null for one ours can't hold. */
function readRule(calendarRule: string, start: string): VisitSchedule["repeat"] {
  const rule = Object.fromEntries(calendarRule.replace(/^RRULE:/, "").split(";").map((part) => part.split("=") as [string, string]));
  const { FREQ, INTERVAL = "1", BYDAY, BYMONTHDAY, WKST: _, ...other } = rule;
  const unit = REPEAT_UNITS.find((u) => ({ day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" })[u] === FREQ);
  const weekdays = (BYDAY ? BYDAY.split(",") : []).map((day) => RULE_DAYS.indexOf(day));
  if (!unit || Object.keys(other).length > 0 || weekdays.includes(-1) || (weekdays.length > 0 && unit !== "week")) return null;
  if (BYMONTHDAY && (unit !== "month" || Number(BYMONTHDAY) !== Number(start.slice(8)))) return null;
  return { every: Number(INTERVAL), unit, weekdays };
}

/** How a recurring job is billed; undefined for any other job, and when Jobber didn't say. */
export function mapBilling(job: Pick<JobberJob, "jobType" | "billingType" | "invoiceSchedule" | "startAt">): JobBilling | undefined {
  if (jobType(job.jobType) !== "recurring" || !job.invoiceSchedule) return undefined;
  const type = /FIXED/.test(job.billingType) ? "fixed" : "visit";
  const { billingFrequency, recurrenceSchedule } = job.invoiceSchedule;
  // Jobber doesn't publish its names for these, so they're told by the words in them.
  if (/VISIT/i.test(billingFrequency)) return { type, frequency: "visit", repeat: null };
  if (/COMPLET|CLOS/i.test(billingFrequency)) return { type, frequency: "close", repeat: null };
  const rule = recurrenceSchedule?.calendarRule;
  if (rule && /BYMONTHDAY=-1(;|$)/.test(rule)) return { type, frequency: "month_end", repeat: null };
  const repeat = rule && job.startAt ? readRule(rule, businessDateString(new Date(job.startAt))) : null;
  return repeat ? { type, frequency: "custom", repeat } : { type, frequency: "needed", repeat: null };
}

/**
 * How a recurring job's visits repeat. Jobber gives the rule as in a calendar
 * file ("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR"), and none for "As needed". Null
 * for a rule we can't follow: its visits are copied all the same.
 */
export function mapSchedule(job: Pick<JobberJob, "jobType" | "visitSchedule">): VisitSchedule | null {
  const theirs = job.visitSchedule;
  if (jobType(job.jobType) !== "recurring" || !theirs?.startDate || !theirs.endDate) return null;
  const start = businessDateString(new Date(theirs.startDate));
  // The hours come with today's date, or any other.
  const clock = (time: string) => toBusinessDateTimeInput(new Date(time)).slice(11);
  const times = theirs.startTime && theirs.endTime ? { start: clock(theirs.startTime), end: clock(theirs.endTime) } : null;
  const rule = theirs.recurrenceSchedule?.calendarRule;
  const repeat = rule ? readRule(rule, start) : null;
  if (rule && !repeat) return null;
  return storedSchedule({ start, last: businessDateString(new Date(theirs.endDate)), times, repeat });
}

/** Only whether the job is finished. Late, today and so on are for us to work out. */
export function jobStatus(job: Pick<JobberJob, "completedAt" | "jobStatus" | "startAt">): "new" | "scheduled" | "completed" | "closed" {
  if (job.jobStatus === "archived") return "closed";
  if (job.completedAt) return "completed";
  return job.startAt ? "scheduled" : "new";
}

/** Our number for one of Jobber's, or null when it isn't a plain number. */
export const wholeNumber = (text: string): number | null => (/^\d{1,9}$/.test(text) && Number(text) > 0 ? Number(text) : null);

export function mapVisitTimes(visit: Pick<JobberVisit, "allDay" | "startAt" | "endAt">) {
  if (!visit.startAt) return NO_DATE;
  const start = new Date(visit.startAt);
  if (visit.allDay) {
    const first = businessDateString(start);
    const last = visit.endAt ? businessDateString(new Date(visit.endAt)) : first;
    const nextDay = startOfBusinessDay(addCalendarDays(last < first ? first : last, 1));
    return { startTime: startOfBusinessDay(first), endTime: new Date(nextDay.getTime() - 1000), allDay: true };
  }
  const end = visit.endAt ? new Date(visit.endAt) : start;
  return { startTime: start, endTime: end < start ? start : end, allDay: false };
}

// ---- Invoices, hours and expenses -------------------------------------------------

/** The jobs an invoice is for; finished ones are kept apart in Jobber. */
export const invoiceJobs = (invoice: Pick<JobberInvoice, "jobs" | "archivedJobs">): JobRef[] => [
  ...new Map([...invoice.jobs.nodes, ...invoice.archivedJobs.nodes].map((job) => [job.id, job])).values(),
];

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (at: string | null) => (at ? businessDateString(new Date(at)) : null);

const INVOICE_STATUS: Record<string, "draft" | "sent" | "void" | "bad_debt"> = { draft: "draft", voided: "void", bad_debt: "bad_debt" };

// Without Jobber's own days, these are read as a number of days even when they
// happen to end with the month (issued on the 16th, 15 days).
const USUAL_DAYS = [0, 7, 15, 30, 45, 60];

/** Jobber gives the days, also on a draft. The end of a month shows only in the dates. */
function theirTerms(issueDate: string | null, dueDate: string | null, net: number | null): Terms {
  const given = net !== null && net >= 0 ? inDays(net) : null;
  if (!issueDate || !dueDate || dueDate < issueDate) return given ?? NO_TERMS;
  const days = inDays(Math.round((Date.parse(dueDate) - Date.parse(issueDate)) / DAY_MS));
  if (given ? given.termsDays === days.termsDays : USUAL_DAYS.includes(days.termsDays!)) return days;
  const end = TERMS_ENDS.find(({ value }) => dueDateFor(issueDate, { termsDays: null, termsEnd: value }) === dueDate);
  return end ? { termsDays: null, termsEnd: end.value } : given ?? days;
}

/** Past due isn't taken over: it follows from the due date. Paid is set once the payments are saved. */
export function invoiceFacts(invoice: Pick<JobberInvoice, "invoiceStatus" | "issuedDate" | "dueDate" | "invoiceNet" | "subject" | "message">) {
  const issueDate = dayOf(invoice.issuedDate);
  const dueDate = dayOf(invoice.dueDate);
  return {
    status: INVOICE_STATUS[invoice.invoiceStatus] ?? "sent",
    issueDate,
    dueDate,
    ...theirTerms(issueDate, dueDate, invoice.invoiceNet ?? null),
    subject: invoice.subject?.trim() || null,
    message: invoice.message?.trim() || null,
  };
}

/** Money received, and given back. Jobber keeps other adjustments in the same list. */
export function mapPayments(records: JobberPayment[]) {
  return records.flatMap((record) => {
    const { adjustmentType: type, entryDate } = record;
    const amount = type === "REFUND" ? -Math.abs(record.amount) : type === "PAYMENT" || type === "DEPOSIT" ? record.amount : 0;
    return amount === 0 ? [] : [{ amount: cents(amount), paidOn: businessDateString(new Date(entryDate)), type }];
  });
}

const CATEGORY_NAMES: Record<string, string> = { BREAK, DRIVING: "Driving", OFFICE: "Office", SUPPLIES: "Supplies", GENERAL };

export function mapTime(
  entry: Pick<JobberTime, "startAt" | "endAt" | "finalDuration" | "label" | "timeSheetCategory" | "note" | "labourRate" | "approved">,
  jobId: string | null,
  requestId: string | null = null,
) {
  const clockIn = new Date(entry.startAt);
  return {
    jobId,
    requestId: jobId ? null : requestId,
    // Time on a visit carries the visit's title; time put on the job by hand has none.
    onVisit: !!jobId && !!entry.label?.trim(),
    category: jobId || requestId ? null : CATEGORY_NAMES[entry.timeSheetCategory ?? ""] ?? (entry.label?.trim() || GENERAL),
    clockIn,
    clockOut: entry.endAt ? new Date(entry.endAt) : new Date(clockIn.getTime() + entry.finalDuration * 1000),
    laborRate: entry.labourRate,
    notes: entry.note?.trim() || null,
    approvalStatus: entry.approved ? ("approved" as const) : ("pending" as const),
  };
}

export const mapExpense = (expense: Pick<JobberExpense, "title" | "description" | "date" | "total">) => ({
  name: expense.title.trim() || "(no name)",
  description: expense.description?.trim() || null,
  spentOn: businessDateString(new Date(expense.date)),
  amount: cents(expense.total ?? 0),
});
