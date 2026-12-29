import type { TaxRate } from "@/lib/settings";
import { formatRate, sameTax, toNumber, type Pricing } from "@/lib/totals";

// "Discount and Tax" under the line items of a quote, job or invoice.
export function PricingForm({
  action,
  pricing,
  rates,
}: {
  action: (formData: FormData) => Promise<void>;
  pricing: Pricing;
  rates: TaxRate[];
}) {
  // Also the same parts: they round differently.
  const match = rates.find((r) => sameTax(r, pricing));
  const discount = toNumber(pricing.discountValue);
  // Keyed by what's saved, so the panel closes again after saving.
  const key = [pricing.discountType, discount, pricing.taxName, toNumber(pricing.taxRate)].join("|");
  return (
    <details className="add-panel no-print" key={key}>
      <summary className="btn btn-secondary">Discount and Tax</summary>
      <form action={action} className="form-inline">
        <div className="field">
          <label htmlFor="discountValue">Discount</label>
          <input
            id="discountValue"
            name="discountValue"
            type="number"
            min="0"
            step="0.01"
            placeholder="0"
            defaultValue={discount || ""}
          />
        </div>
        <div className="field">
          <label htmlFor="discountType">Discount in</label>
          <select id="discountType" name="discountType" defaultValue={pricing.discountType ?? "percent"}>
            <option value="percent">%</option>
            <option value="amount">$</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="taxId">Tax</label>
          <select id="taxId" name="taxId" defaultValue={match?.id ?? (pricing.taxName ? "keep" : "")}>
            <option value="">No tax</option>
            {pricing.taxName && !match && (
              <option value="keep">
                {pricing.taxName} ({formatRate(pricing.taxRate)})
              </option>
            )}
            {rates.map((rate) => (
              <option key={rate.id} value={rate.id}>
                {rate.name} ({formatRate(rate.rate)})
              </option>
            ))}
          </select>
          {rates.length === 0 && <span className="meta">Add tax rates in Settings → Billing &amp; Taxes.</span>}
        </div>
        <button type="submit" className="btn">
          Save
        </button>
      </form>
    </details>
  );
}
