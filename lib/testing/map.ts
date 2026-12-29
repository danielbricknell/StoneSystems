// Turns Jobber's records into ours. Pure: no database, no network. Only facts
// are taken over (lines, prices, times, who); line totals, tax, totals and
// statuses are left for the app to work out, so they can be compared.

import { startOfBusinessDay, businessDateString, addCalendarDays } from "../time";
import { lineAmount, totalsFor } from "../totals";

export type JobberLine = {
  name: string;
  description: string;
  quantity: number;
  unitPrice: number;
  unitCost: number | null;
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
  id: string; name: string; phone: string | null; email: string | null; createdAt: string; jobberWebUri: string; billingAddress: Address;
  contacts: { nodes: { name: string | null; role: string | null; isBillingContact: boolean; phones: { nodes: { friendly: string }[] }; emails: { nodes: { address: string }[] } }[] };
};
export type JobberProperty = { id: string; name: string | null; jobberWebUri: string; client: Ref; address: Address };
export type JobberRequest = {
  id: string; title: string | null; requestStatus: string; source: string; createdAt: string; jobberWebUri: string; client: Ref; property: Ref;
  contactName: string | null; email: string | null; phone: string | null;
};
export type JobberQuote = JobberPricing & {
  id: string; quoteNumber: string; title: string | null; message: string | null; quoteStatus: string; sentAt: string | null; createdAt: string;
  jobberWebUri: string; client: Ref; request: Ref; salesperson: Ref; lineItems: { nodes: JobberLine[] };
  amounts: { subtotal: number; discountAmount: number; taxAmount: number; total: number; depositAmount: number };
};
export type JobberJob = {
  id: string; jobNumber: number; title: string | null; instructions: string | null; jobStatus: string; jobType: string; billingType: string;
  startAt: string | null; endAt: string | null; completedAt: string | null; createdAt: string; jobberWebUri: string; total: number;
  client: Ref; quote: Ref; request: Ref; lineItems: { nodes: JobberLine[] };
  taxDetails: { totalTaxAmount: number; totalTaxRate: Rate } | null; property: JobberPricing["property"];
};
export type JobberVisit = {
  id: string; allDay: boolean; startAt: string | null; endAt: string | null; isComplete: boolean; visitStatus: string; instructions: string | null;
  createdAt: string; job: { id: string; jobNumber: number }; assignedUsers: { nodes: { id: string }[] } | null;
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
    unitCost: line.unitCost,
  };
}

/** A quote's line: also whether the customer can leave it out, and whether it's in. */
export const mapQuoteLine = (line: JobberLine) => ({
  ...mapLine(line),
  optional: Boolean(line.optional),
  selected: !line.optional || Boolean(line.recommended),
});

/** What we'd have to round: we keep 2 decimals of a quantity and 4 of a price. */
export function roundedLines(lines: JobberLine[]): string[] {
  const more = (n: number, decimals: number) => Math.abs(n - Number(n.toFixed(decimals))) > 1e-7;
  return lines.filter((l) => more(l.quantity, 2) || more(l.unitPrice, 4)).map((l) => `${l.name}: ${l.quantity} x ${l.unitPrice}`);
}

export function mapPricing(p: Pick<JobberPricing, "discount" | "taxDetails">) {
  const discount = p.discount && p.discount.rate > 0 ? p.discount : null;
  const rate = p.taxDetails?.totalTaxRate;
  const taxed = Boolean(rate && rate.tax > 0);
  return {
    discountType: discount ? (discount.type === "Percent" ? ("percent" as const) : ("amount" as const)) : null,
    discountValue: discount ? discount.rate : null,
    taxName: taxed ? rate!.name || "Tax" : null,
    taxRate: taxed ? rate!.tax : null,
  };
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

const QUOTE_STATUS: Record<string, "draft" | "sent" | "accepted" | "expired" | "converted"> = {
  draft: "draft",
  awaiting_response: "sent",
  changes_requested: "sent",
  approved: "accepted",
  converted: "converted",
  archived: "expired",
};
export const quoteStatus = (status: string) => QUOTE_STATUS[status] ?? "draft";

export const requestStatus = (status: string): "new" | "reviewed" | "converted" =>
  status === "converted" ? "converted" : ["new", "needs_approval"].includes(status) ? "new" : "reviewed";

/** Only whether the job is finished. Late, today and so on are for us to work out. */
export function jobStatus(job: Pick<JobberJob, "completedAt" | "jobStatus" | "startAt">): "new" | "scheduled" | "completed" | "closed" {
  if (job.jobStatus === "archived") return "closed";
  if (job.completedAt) return "completed";
  return job.startAt ? "scheduled" : "new";
}

/** Our number for one of Jobber's, or null when it isn't a plain number. */
export const wholeNumber = (text: string): number | null => (/^\d{1,9}$/.test(text) && Number(text) > 0 ? Number(text) : null);

export function mapVisitTimes(visit: Pick<JobberVisit, "allDay" | "startAt" | "endAt">) {
  if (!visit.startAt) return { problem: "This visit has no date in Jobber. Our visits need one." };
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
