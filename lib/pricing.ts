// Discount and tax on quotes, jobs and invoices: the default for new ones and
// reading the "Discount and Tax" form. Server-only.

import { numberOrNull, str } from "./form-data";
import { prisma } from "./prisma";
import { getSetting, type TaxRate } from "./settings";
import { sameTax, type Pricing } from "./totals";

const taxOf = (rate: TaxRate | undefined) => ({ taxName: rate?.name ?? null, taxRate: rate?.rate ?? null, taxParts: rate?.parts ?? [] });

/** The tax a new quote, job or invoice starts with: its property's, else the default (Settings → Billing & Taxes). */
export async function taxFor(propertyId: string | null, db: Pick<typeof prisma, "property" | "appSetting"> = prisma) {
  const { rates, defaultId } = await getSetting("billing.taxRates", db);
  const property = propertyId ? await db.property.findUnique({ where: { id: propertyId }, select: { taxRateId: true } }) : null;
  return taxOf(rates.find((r) => r.id === property?.taxRateId) ?? rates.find((r) => r.id === defaultId));
}

/** The new property's tax when a record moves to it, unless someone chose another tax than its old property's. */
export async function taxAfterMove(record: Pricing & { propertyId: string | null }, propertyId: string | null) {
  if (record.propertyId === propertyId) return {};
  const old = await taxFor(record.propertyId);
  const unchanged = old.taxName ? sameTax({ name: old.taxName, rate: old.taxRate ?? 0, parts: old.taxParts }, record) : !record.taxName;
  return unchanged ? taxFor(propertyId) : {};
}

/** The discount and tax columns of a record, for copying to another one. */
export function pricingOf<T extends Pricing>(record: T) {
  return {
    discountType: record.discountType,
    discountValue: record.discountValue as T["discountValue"],
    taxName: record.taxName,
    taxRate: record.taxRate as T["taxRate"],
    taxParts: (record.taxParts ?? []) as NonNullable<T["taxParts"]>,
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
  return { ...discount, ...taxOf(rate) };
}
