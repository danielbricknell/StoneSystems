// What a quote, job or invoice adds up to: the lines, less the discount, plus
// tax on the taxable lines. Worked in cents so nothing drifts.
//
// It has to come to what Jobber makes of it, so its rules are followed exactly
// (https://help.getjobber.com/en/articles/discounts/, checked against every
// invoice in Jobber):
// - On a quote or job the discount comes off the untaxed lines first, and only
//   what's left of it lowers the tax. An invoice shares it over all lines,
//   except one for part of a job, which follows the job so the parts add up.
// - A tax rate made up of a state and county part is rounded part by part.

import { money } from "./money";

type Num = number | { toNumber(): number } | null | undefined;

export function toNumber(value: Num): number {
  return value === null || value === undefined ? 0 : typeof value === "number" ? value : value.toNumber();
}

export type Pricing = {
  discountType: "percent" | "amount" | null;
  discountValue: Num;
  taxName: string | null;
  taxRate: Num; // percent, e.g. 7.25
  /** What the rate is made up of, e.g. 4.75, 2 and 0.5; none when it's one tax. */
  taxParts?: Num[];
  /** Share the discount over all lines (a whole invoice); otherwise the untaxed ones go first. */
  sharedDiscount?: boolean;
  /** What the tax is, instead of working it out: on a record copied from elsewhere. */
  taxAmount?: Num;
  /** Likewise the total, when the one that was billed isn't the sum of the rest. */
  billedTotal?: Num;
};

export type Totals = { subtotal: number; discount: number; tax: number; total: number };

/** Quantity times the price of one, to the cent. Prices can have 4 decimals, so half cents are common. */
export function lineAmount(quantity: number, unitPrice: number): number {
  return Math.round(Number((quantity * unitPrice * 100).toFixed(6))) / 100;
}

/** A quote's lines without the optional ones the customer hasn't chosen. */
export const countedLines = <L extends { optional: boolean; selected: boolean }>(lines: L[]): L[] =>
  lines.filter((line) => !line.optional || line.selected);

const cents = (value: Num) => Math.round(toNumber(value) * 100);

/** Whole cents; the little bit keeps half a cent from being held as just less. */
const whole = (value: number) => Math.round(value + 1e-6);

/** The rate's parts, or the rate itself when they don't make it up. */
function partsOf({ taxRate, taxParts = [] }: Pricing): number[] {
  const rate = toNumber(taxRate);
  const parts = taxParts.map(toNumber);
  return Math.abs(parts.reduce((sum, part) => sum + part, 0) - rate) < 1e-6 ? parts : [rate];
}

/** What the taxed and untaxed lines come to after the discount, in cents (not rounded). */
export function netOfDiscount(lines: { lineTotal: Num; taxable: boolean }[], pricing: Pricing) {
  const sum = (taxable: boolean) => lines.reduce((total, line) => total + (line.taxable === taxable ? cents(line.lineTotal) : 0), 0);
  const [taxed, untaxed] = [sum(true), sum(false)];
  const subtotal = taxed + untaxed;
  const value = toNumber(pricing.discountValue);
  const wanted =
    pricing.discountType === "percent"
      ? whole((subtotal * value) / 100)
      : pricing.discountType === "amount"
        ? Math.round(value * 100)
        : 0;
  const discount = Math.min(Math.max(wanted, 0), Math.max(subtotal, 0));
  const offTaxed = !pricing.sharedDiscount
    ? Math.max(discount - Math.max(untaxed, 0), 0)
    : subtotal > 0
      ? (discount * taxed) / subtotal
      : 0;
  return { subtotal, discount, taxed: taxed - offTaxed, untaxed: untaxed - (discount - offTaxed) };
}

export function totalsFor(lines: { lineTotal: Num; taxable: boolean }[], pricing: Pricing): Totals {
  const { subtotal, discount, taxed } = netOfDiscount(lines, pricing);
  const fixed = pricing.taxAmount ?? null;
  const tax = fixed !== null ? cents(fixed) : partsOf(pricing).reduce((sum, part) => sum + whole((taxed * part) / 100), 0);
  const billed = pricing.billedTotal ?? null;
  return {
    subtotal: subtotal / 100,
    discount: discount / 100,
    tax: tax / 100,
    total: billed !== null ? toNumber(billed) : (subtotal - discount + tax) / 100,
  };
}

/** Whether a record is taxed at this rate of Settings, also with the same parts. */
export const sameTax = (rate: { name: string; rate: number; parts: number[] }, { taxName, taxRate, taxParts = [] }: Pricing): boolean =>
  rate.name === taxName && rate.rate === toNumber(taxRate) && rate.parts.join() === taxParts.map(toNumber).join();

/** "7.25%" */
export function formatRate(rate: Num): string {
  return `${Number(toNumber(rate).toFixed(4))}%`;
}

/** The lines under a line item table; just the total when nothing's added or taken off. */
export function totalsFooter(totals: Totals, pricing: Pricing): { label: string; value: string; strong?: boolean }[] {
  const rows: { label: string; value: string; strong?: boolean }[] = [];
  if (totals.discount || pricing.taxName || totals.tax) rows.push({ label: "Subtotal", value: money(totals.subtotal) });
  if (totals.discount) {
    const percent = pricing.discountType === "percent" ? ` (${formatRate(pricing.discountValue)})` : "";
    rows.push({ label: `Discount${percent}`, value: money(-totals.discount) });
  }
  if (pricing.taxName) {
    rows.push({ label: `${pricing.taxName} (${formatRate(pricing.taxRate)})`, value: money(totals.tax) });
  } else if (totals.tax) {
    rows.push({ label: "Tax", value: money(totals.tax) });
  }
  return [...rows, { label: "Total", value: money(totals.total), strong: true }];
}
