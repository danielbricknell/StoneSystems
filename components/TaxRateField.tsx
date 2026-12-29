import { getSetting } from "@/lib/settings";
import { formatRate } from "@/lib/totals";

/** A property's tax rate: what its new quotes, jobs and invoices start with. */
export async function TaxRateField({ value = null }: { value?: string | null }) {
  const { rates, defaultId } = await getSetting("billing.taxRates");
  const standard = rates.find((rate) => rate.id === defaultId);
  return (
    <div className="field">
      <label htmlFor="taxRateId">Tax rate</label>
      <select id="taxRateId" name="taxRateId" defaultValue={rates.some((rate) => rate.id === value) ? value! : ""}>
        <option value="">Default ({standard ? `${standard.name}, ${formatRate(standard.rate)}` : "no tax"})</option>
        {rates.map((rate) => (
          <option key={rate.id} value={rate.id}>
            {rate.name} ({formatRate(rate.rate)})
          </option>
        ))}
      </select>
    </div>
  );
}
