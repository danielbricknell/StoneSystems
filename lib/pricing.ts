// Discount and tax on quotes, jobs and invoices: the default for new ones and
// reading the "Discount and Tax" form. Server-only.

import { numberOrNull, str } from "./form-data";
import { getSetting } from "./settings";
import type { Pricing } from "./totals";

/** The tax new quotes and jobs start with (Settings → Billing & Taxes). */
export async function defaultTax(): Promise<{ taxName: string | null; taxRate: number | null }> {
  const { rates, defaultId } = await getSetting("billing.taxRates");
  const rate = rates.find((r) => r.id === defaultId);
  return { taxName: rate?.name ?? null, taxRate: rate?.rate ?? null };
}

/** The discount and tax columns of a record, for copying to another one. */
export function pricingOf<T extends Pricing>(record: T) {
  return {
    discountType: record.discountType,
    discountValue: record.discountValue as T["discountValue"],
    taxName: record.taxName,
    taxRate: record.taxRate as T["taxRate"],
  };
}

/** Reads the form. "keep" leaves a tax that's no longer in Settings as it was. */
export async function readPricing(formData: FormData) {
  const value = Math.max(numberOrNull(formData, "discountValue") ?? 0, 0);
  const type = str(formData, "discountType") === "amount" ? ("amount" as const) : ("percent" as const);
  const discount =
    value > 0
      ? { discountType: type, discountValue: type === "percent" ? Math.min(value, 100) : value }
      : { discountType: null, discountValue: null };

  const taxId = str(formData, "taxId");
  if (taxId === "keep") return discount;
  const { rates } = await getSetting("billing.taxRates");
  const rate = rates.find((r) => r.id === taxId);
  return { ...discount, taxName: rate?.name ?? null, taxRate: rate?.rate ?? null };
}
