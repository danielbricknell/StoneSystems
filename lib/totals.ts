// What a quote, job or invoice adds up to: the lines, less the discount, plus
// tax. As in Jobber the discount comes off before tax, spread over every line,
// and only taxable lines are taxed. Worked in cents so nothing drifts.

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
  /** What the tax is, instead of working it out: on an invoice copied from elsewhere. */
  taxAmount?: Num;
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

export function totalsFor(lines: { lineTotal: Num; taxable: boolean }[], pricing: Pricing): Totals {
  const subtotal = lines.reduce((sum, line) => sum + cents(line.lineTotal), 0);
  const taxable = lines.reduce((sum, line) => sum + (line.taxable ? cents(line.lineTotal) : 0), 0);

  const value = toNumber(pricing.discountValue);
  const wanted =
    pricing.discountType === "percent"
      ? Math.round((subtotal * value) / 100)
      : pricing.discountType === "amount"
        ? Math.round(value * 100)
        : 0;
  const discount = Math.min(Math.max(wanted, 0), Math.max(subtotal, 0));

  const taxedPart = subtotal > 0 ? taxable - (discount * taxable) / subtotal : taxable;
  const fixed = pricing.taxAmount ?? null;
  const tax = fixed !== null ? cents(fixed) : Math.round((taxedPart * toNumber(pricing.taxRate)) / 100);
  return {
    subtotal: subtotal / 100,
    discount: discount / 100,
    tax: tax / 100,
    total: (subtotal - discount + tax) / 100,
  };
}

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
