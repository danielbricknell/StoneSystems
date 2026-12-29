// A job billed in parts (Jobber's payment schedule): what each payment comes
// to, and the lines of the invoice that bills it. Only sums: no database.
//
// What's been invoiced is fixed. The payments still to come share whatever is
// left of the job's total, in proportion to their percent or amount, and the
// last one takes exactly what's left. So the payments always add up to the
// job, also when its price changes after the first invoice.

import { invoicePaid, type InvoiceLike } from "./invoices";
import { netOfDiscount, toNumber, totalsFor, type Pricing } from "./totals";

type Num = number | { toNumber(): number } | null | undefined;

const cents = (value: Num) => Math.round(toNumber(value) * 100);
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export const SCHEDULE_LIMITS = { payments: 24, nameLength: 100 } as const;

/** Not void: it counts towards what's been billed. */
export const isActive = (invoice: { status: string }) => invoice.status !== "void";

// ---- What each payment comes to -------------------------------------------------

type Weighted = { percent: Num; amount: Num };

/** Shares `total` over the weights, to the cent; the last takes the leftover. */
export function shareOut(total: number, items: Weighted[]): number[] {
  const all = cents(total);
  const weights = items.map((item) => Math.max(toNumber(item.percent ?? item.amount), 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  let given = 0;
  return weights.map((weight, i) => {
    const share = i === weights.length - 1 ? all - given : sum > 0 ? Math.round((all * weight) / sum) : 0;
    given += share;
    return share / 100;
  });
}

type Item<I> = Weighted & { id: string; name: string; invoices: I[] };

export type ScheduleRow<I> = {
  id: string;
  name: string;
  invoice: I | null;
  total: number;
  percent: number; // of the job's total, to 2 decimals
};

/**
 * Where a job's billing stands. `items` are in order; `invoices` are all of
 * the job's invoices.
 */
export function scheduleState<I extends InvoiceLike>(jobTotal: number, items: Item<I>[], invoices: I[]) {
  const active = invoices.filter(isActive);
  const sum = (list: I[], value: (invoice: I) => number) => list.reduce((a, invoice) => a + cents(value(invoice)), 0) / 100;
  const billed = sum(active, (invoice) => toNumber(invoice.total));
  const remaining = (cents(jobTotal) - cents(billed)) / 100;
  const paid = sum(active, invoicePaid);
  const draft = sum(
    active.filter((invoice) => invoice.status === "draft"),
    (invoice) => toNumber(invoice.total) - invoicePaid(invoice),
  );

  const invoiceOf = (item: Item<I>) => item.invoices.find(isActive) ?? null;
  const open = items.filter((item) => !invoiceOf(item));
  const shares = shareOut(remaining, open);
  const percentOf = (amount: number) => (jobTotal ? Math.round((amount / jobTotal) * 10_000) / 100 : 0);
  const rows: ScheduleRow<I>[] = items.map((item) => {
    const invoice = invoiceOf(item);
    const total = invoice ? toNumber(invoice.total) : shares[open.indexOf(item)]!;
    return { id: item.id, name: item.name, invoice, total, percent: percentOf(total) };
  });
  return {
    rows,
    billed,
    remaining,
    paid,
    draft,
    awaiting: (cents(billed) - cents(paid) - cents(draft)) / 100,
    openCount: open.length,
    percentOf,
  };
}

// ---- The invoice for one payment ------------------------------------------------

export type BillableLine = {
  id: string;
  inventoryItemId: string | null;
  description: string;
  quantity: Num;
  unitPrice: Num;
  lineTotal: Num;
  taxable: boolean;
};

export type InvoiceLine = {
  jobLineItemId: string | null;
  isCatchUp: boolean;
  inventoryItemId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  taxable: boolean;
};

type BilledLine = { jobLineItemId: string | null; isCatchUp: boolean; quantity: Num; lineTotal: Num; taxable: boolean };
type BilledInvoice = Pricing & { lineItems: BilledLine[] };

const MAX_ROUNDING_CENTS = 5;

/**
 * The lines and discount of an invoice for `target`, out of `remaining` still
 * to bill. Each job line is billed for that share of what's left of it. With
 * `exact` (the last payment, or one in $) the total is `target` to the cent.
 */
export function progressInvoice({
  lines,
  pricing,
  billed,
  target,
  remaining,
  exact,
}: {
  lines: BillableLine[];
  pricing: Pricing;
  billed: BilledInvoice[]; // the earlier invoices (not void)
  target: number;
  remaining: number;
  exact: boolean;
}): {
  lines: InvoiceLine[];
  discountType: Pricing["discountType"];
  discountValue: number | null;
  /** Only when nothing else reaches `target`: the tax with the last cents in it. */
  taxAmount: number | null;
} {
  const share = target / remaining;
  const billedLines = billed.flatMap((invoice) => invoice.lineItems);
  const result: InvoiceLine[] = [];
  for (const line of lines) {
    const before = billedLines.filter((b) => b.jobLineItemId === line.id);
    const quantity = toNumber(line.quantity) - before.reduce((sum, b) => sum + (b.isCatchUp ? 0 : toNumber(b.quantity)), 0);
    const total = cents(line.lineTotal) - before.reduce((sum, b) => sum + cents(b.lineTotal), 0);
    const priceInCents = toNumber(line.unitPrice) * 100; // can be part of a cent
    // A price change also applies to the part that's already billed. That goes
    // on a line of its own, so quantity times price is right on this one. What
    // quantities lose by keeping 4 decimals doesn't count as a price change.
    const catchUp = Math.round((total - quantity * priceInCents) * share);
    const lostToRounding = MAX_ROUNDING_CENTS + priceInCents * 0.0001 * (before.length + 1);
    const priceChanged = before.length > 0 && Math.abs(catchUp) > lostToRounding;
    const part = { quantity: round4(quantity * share), total: Math.round(total * share) - (priceChanged ? catchUp : 0) };
    if (part.quantity !== 0 || part.total !== 0) {
      result.push({
        jobLineItemId: line.id,
        isCatchUp: false,
        inventoryItemId: line.inventoryItemId,
        description: line.description,
        quantity: part.quantity,
        unitPrice: toNumber(line.unitPrice),
        lineTotal: part.total / 100,
        taxable: line.taxable,
      });
    }
    if (priceChanged) {
      result.push({
        ...extraLine(`${line.description} (price change on the part already invoiced)`),
        jobLineItemId: line.id,
        isCatchUp: true,
        unitPrice: catchUp / 100,
        lineTotal: catchUp / 100,
        taxable: line.taxable,
      });
    }
  }

  let discountValue = pricing.discountType === null ? null : toNumber(pricing.discountValue);
  if (pricing.discountType === "amount") {
    const given = billed.reduce((sum, invoice) => sum + cents(totalsFor(invoice.lineItems, invoice).discount), 0);
    const left = Math.max(cents(pricing.discountValue) - given, 0);
    discountValue = Math.round(left * share) / 100;
  }
  const discount = { discountType: discountValue ? pricing.discountType : null, discountValue: discountValue || null };
  const invoicePricing = { ...pricing, ...discount };
  const off = (list: InvoiceLine[]) => cents(target) - cents(totalsFor(list, invoicePricing).total);

  // Anything more than rounding is because the job changed since an earlier
  // invoice (a line removed, another discount) or that invoice was edited. It
  // gets its own line, taxed like what it makes up for, so the sales tax on
  // all the invoices together is right too.
  const jobNet = netOfDiscount(lines, pricing);
  const billedNet = billed.map((invoice) => netOfDiscount(invoice.lineItems, invoice));
  const wanted = (key: "taxed" | "untaxed") => (jobNet[key] - billedNet.reduce((sum, net) => sum + net[key], 0)) * share;
  let complete = [...result];
  for (const [taxable, amount] of missingBeforeDiscount(result, invoicePricing, wanted("taxed"), wanted("untaxed"))) {
    complete.push(withTotal({ ...extraLine("Adjustment for changes since earlier invoices"), taxable }, amount));
  }
  // What's left then is the tax itself: the rate changed.
  complete = withExtra(complete, extraLine("Tax difference on earlier invoices"), off);
  // As in Jobber, a share in % may come out a cent different from its share of
  // the total; the last payment makes up for it.
  const final = exact ? toTheCent(complete, off) : complete;
  // A rate in parts is rounded part by part, so a cent more on a line can add
  // two or three to the total and skip the one that's wanted.
  const left = exact ? off(final) : 0;
  const taxAmount = left ? (cents(totalsFor(final, invoicePricing).tax) + left) / 100 : null;
  return { lines: final, ...discount, taxAmount };
}

/**
 * What the taxed and untaxed lines are short of, in cents, to come to these
 * amounts after the discount. The discount comes off the untaxed lines first,
 * as on every invoice for part of a job.
 */
function missingBeforeDiscount(lines: InvoiceLine[], pricing: Pricing, taxed: number, untaxed: number): [taxable: boolean, amount: number][] {
  const now = netOfDiscount(lines, pricing);
  const rounding = (n: number) => Math.abs(n) <= MAX_ROUNDING_CENTS;
  if (rounding(taxed - now.taxed) && rounding(untaxed - now.untaxed)) return [];
  const value = toNumber(pricing.discountValue);
  const after = taxed + untaxed;
  if (pricing.discountType === "percent" && value >= 100) return [];
  const discount =
    after <= 0 || !pricing.discountType ? 0 : pricing.discountType === "percent" ? (after * value) / (100 - value) : value * 100;

  const sum = (taxable: boolean) => lines.reduce((total, line) => total + (line.taxable === taxable ? cents(line.lineTotal) : 0), 0);
  // Nothing of the untaxed lines is left: any amount up to the discount does, so the lines there can stay.
  const untaxedLines = rounding(untaxed) ? Math.min(Math.max(sum(false), 0), discount) : untaxed > 0 ? untaxed + discount : untaxed;
  const taxedLines = taxed + Math.max(discount - Math.max(untaxedLines, 0), 0);
  const missing: [boolean, number][] = [
    [true, Math.round(taxedLines - sum(true))],
    [false, Math.round(untaxedLines - sum(false))],
  ];
  return missing.filter(([, amount]) => !rounding(amount));
}

const extraLine = (description: string): InvoiceLine => ({
  jobLineItemId: null,
  isCatchUp: false,
  inventoryItemId: null,
  description,
  quantity: 1,
  unitPrice: 0,
  lineTotal: 0,
  taxable: false,
});
const withTotal = (line: InvoiceLine, amount: number): InvoiceLine => ({
  ...line,
  lineTotal: amount / 100,
  unitPrice: line.jobLineItemId && !line.isCatchUp ? line.unitPrice : amount / 100,
});

/** Adds the line with whatever amount makes `missing` go away, when that's more than rounding. */
function withExtra(lines: InvoiceLine[], extra: InvoiceLine, missing: (lines: InvoiceLine[]) => number): InvoiceLine[] {
  if (Math.abs(missing(lines)) <= MAX_ROUNDING_CENTS) return lines;
  let amount = 0;
  for (let i = 0; i < 20; i++) {
    const wrong = Math.round(missing([...lines, withTotal(extra, amount)]));
    if (Math.abs(wrong) <= 1) break;
    amount += wrong;
  }
  return [...lines, withTotal(extra, amount)];
}

/**
 * Moves a few cents between lines until the total is right. Discount and tax
 * are rounded too, so one line can't reach every total: two lines are tried
 * next, then a "Rounding" line. Unchanged when none of that does it.
 */
function toTheCent(lines: InvoiceLine[], off: (lines: InvoiceLine[]) => number): InvoiceLine[] {
  if (off(lines) === 0) return lines;
  const steps = Array.from({ length: 2 * MAX_ROUNDING_CENTS }, (_, i) => (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 1));
  const biggest = lines.map((_, i) => i).sort((a, b) => Math.abs(lines[b]!.lineTotal) - Math.abs(lines[a]!.lineTotal));
  const move = (list: InvoiceLine[], index: number, step: number) =>
    list.map((line, i) => (i === index ? withTotal(line, cents(line.lineTotal) + step) : line));

  for (const index of biggest) {
    for (const step of steps) {
      const moved = move(lines, index, step);
      if (off(moved) === 0) return moved;
    }
  }
  const rounded = [...lines, extraLine("Rounding")];
  const pairs = [
    ...biggest.slice(1).map((other) => ({ list: lines, other })),
    { list: rounded, other: rounded.length - 1 },
  ];
  for (const { list, other } of pairs) {
    for (const otherStep of steps) {
      for (const step of [0, ...steps]) {
        const moved = move(move(list, other, otherStep), biggest[0] ?? other, step);
        if (off(moved) === 0) return moved;
      }
    }
  }
  return lines;
}

// ---- Editing the schedule ---------------------------------------------------------

export type ScheduleInput = {
  splitBy: "percent" | "amount";
  payments: { id: string | null; name: string; value: number }[]; // the ones not invoiced yet, in order
};

/** What the payments not invoiced yet have to add up to. */
export function leftToSchedule(splitBy: "percent" | "amount", jobTotal: number, billed: number): number {
  if (splitBy === "amount") return (cents(jobTotal) - cents(billed)) / 100;
  return jobTotal ? Math.round((1 - billed / jobTotal) * 10_000) / 100 : 0;
}

/** Why the schedule can't be saved, or null. */
export function scheduleProblem(input: ScheduleInput, jobTotal: number, billed: number): string | null {
  const { splitBy, payments } = input;
  if (payments.length > SCHEDULE_LIMITS.payments) return `Use at most ${SCHEDULE_LIMITS.payments} payments.`;
  if (payments.some((p) => !p.name.trim())) return "Give every payment a name.";
  if (payments.some((p) => !Number.isFinite(p.value) || p.value <= 0)) {
    return "Every payment needs a number above zero.";
  }
  const left = leftToSchedule(splitBy, jobTotal, billed);
  const sum = payments.reduce((total, p) => total + Math.round(p.value * 100), 0) / 100;
  if (Math.round(sum * 100) === Math.round(left * 100)) return null;
  const show = (n: number) =>
    splitBy === "percent"
      ? `${n}%`
      : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `The payments not invoiced yet add up to ${show(sum)}; they have to add up to ${show(left)}.`;
}
