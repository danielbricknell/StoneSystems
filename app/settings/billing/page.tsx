import { TermsField } from "@/components/TermsField";
import { termsValue } from "@/lib/payment-terms";
import { getSetting } from "@/lib/settings";
import { BILLING_FREQUENCIES, BILLING_TYPES } from "@/lib/recurring-billing";
import { NUMBERED, nextNumber } from "@/lib/record-numbers";
import { saveInvoiceSettings, saveNextNumbers, savePaymentMethods, saveRecurringSettings, saveTaxRates } from "../actions";
import { pageAdmin } from "@/lib/permissions";

const SAVED: Record<string, string> = {
  tax: "Tax rates saved.",
  invoices: "Invoice settings saved.",
  recurring: "Recurring job settings saved.",
  methods: "Payment methods saved.",
  numbers: "Numbers saved.",
};

const ERRORS: Record<string, string> = {
  tax: "Tax rates not saved. Each one needs a name and a rate from 0 to 100.",
  "tax-used": "Tax rates not saved. A rate that properties use can't be removed. Give those properties another rate first.",
  invoices: "Invoice settings not saved. Payment terms have to be whole numbers of days from 0 to 365, and the default payment schedule has to add up to 100%.",
  recurring: "Recurring job settings not saved. Choose one of the options.",
  methods: "Payment methods not saved. Keep at least one.",
  numbers: "Not all numbers were saved. The next number has to be higher than every number already used.",
};

const NUMBER_LABELS = { quotes: "Next quote number", jobs: "Next job number", invoices: "Next invoice number" };
const NEW_RATE_ROWS = [0, 1];

export default async function BillingSettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const [{ rates, defaultId }, invoices, recurring, methods, numbers] = await Promise.all([
    getSetting("billing.taxRates"),
    getSetting("billing.invoices"),
    getSetting("billing.recurring"),
    getSetting("billing.paymentMethods"),
    Promise.all(NUMBERED.map(async (kind) => ({ kind, next: await nextNumber(kind) }))),
  ]);
  const saved = SAVED[searchParams.saved ?? ""];
  const error = ERRORS[searchParams.error ?? ""];

  return (
    <>
      <div className="page-header">
        <h1>Billing &amp; Taxes</h1>
      </div>

      {saved && (
        <p className="notice notice-success" role="status">
          {saved}
        </p>
      )}
      {error && (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
      )}

      <div className="card">
        <p className="section-title">Tax rates</p>
        <p className="meta">
          The choices under Discount and Tax on quotes, jobs and invoices. New ones start with the tax rate of their
          property, or with the default if the property has none. Changing a rate here doesn&apos;t change work that
          already exists.
        </p>
        <form action={saveTaxRates} className="stack" key={JSON.stringify(rates) + defaultId}>
          <div className="table-scroll">
            <table className="table-compact tax-rates">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Rate (%)</th>
                  <th>Default</th>
                </tr>
              </thead>
              <tbody>
                {[...rates, ...NEW_RATE_ROWS.map((n) => ({ id: `new-${n}`, name: "", rate: null, parts: [] as number[] }))].map((rate) => (
                  <tr key={rate.id}>
                    <td className="field">
                      <input type="hidden" name="rateId" value={rate.id} />
                      <input
                        name="rateName"
                        aria-label="Tax name"
                        maxLength={60}
                        placeholder={rate.name ? undefined : "Add a tax rate"}
                        defaultValue={rate.name}
                      />
                    </td>
                    <td className="field">
                      <input
                        name="rateValue"
                        aria-label="Tax rate in percent"
                        inputMode="text"
                        defaultValue={rate.parts.length > 0 ? rate.parts.join(" + ") : (rate.rate ?? "")}
                      />
                    </td>
                    <td>
                      <input
                        type="radio"
                        name="defaultId"
                        aria-label={`Use ${rate.name || "this new rate"} by default`}
                        value={rate.id}
                        defaultChecked={rate.id === defaultId}
                      />
                    </td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={2}>No tax by default</td>
                  <td>
                    <input
                      type="radio"
                      name="defaultId"
                      aria-label="No tax by default"
                      value=""
                      defaultChecked={defaultId === null}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="meta">
            If a rate is made up of parts, such as state and county, add them up: 4.75 + 2 + 0.5. Each part is then
            rounded by itself, as in Jobber. To remove a rate, clear its name.
          </p>
          <div>
            <button type="submit" className="btn">
              Save Tax Rates
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Invoices</p>
        <form action={saveInvoiceSettings} className="stack">
          <div className="form-grid">
            <TermsField key={termsValue(invoices)} value={invoices} choices={invoices.termsChoices} label="Default payment terms" />
            <div className="field">
              <label htmlFor="termsChoices">Terms to choose from (days)</label>
              <input id="termsChoices" name="termsChoices" required maxLength={200} defaultValue={invoices.termsChoices.join(", ")} />
              <span className="meta">0 is due upon receipt. The end of the month and of next month are always there.</span>
            </div>
          </div>
          <p className="meta">A customer can have their own terms, and they can be changed on each invoice.</p>
          <div className="field">
            <label htmlFor="message">Message at the bottom of new invoices</label>
            <textarea id="message" name="message" rows={3} maxLength={2000} defaultValue={invoices.message} />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="scheduleSplit">Default payment schedule (%)</label>
              <input
                id="scheduleSplit"
                name="scheduleSplit"
                required
                maxLength={200}
                defaultValue={invoices.scheduleSplit.join(", ")}
              />
              <span className="meta">
                How a job starts out when it&apos;s split into multiple invoices, e.g. 50, 50 or 30, 30, 40. It has to
                add up to 100.
              </span>
            </div>
            <div className="field">
              <label htmlFor="paymentName">Payment name</label>
              <input id="paymentName" name="paymentName" required maxLength={60} defaultValue={invoices.paymentName} />
              <span className="meta">Numbered on each job: {invoices.paymentName} 1, {invoices.paymentName} 2.</span>
            </div>
          </div>
          <div>
            <button type="submit" className="btn">
              Save Invoice Settings
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Recurring jobs</p>
        <p className="meta">How a new recurring job is billed to start with. It can be changed on each job.</p>
        <form action={saveRecurringSettings} className="stack" key={JSON.stringify(recurring)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="type">Billing type</label>
              <select id="type" name="type" defaultValue={recurring.type}>
                {BILLING_TYPES.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="frequency">Invoicing frequency</label>
              <select id="frequency" name="frequency" defaultValue={recurring.frequency}>
                {/* A custom schedule is for one job. */}
                {BILLING_FREQUENCIES.filter(({ value }) => value !== "custom").map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <button type="submit" className="btn">
              Save Recurring Job Settings
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Payment methods</p>
        <form action={savePaymentMethods} className="stack" key={methods.join()}>
          <div className="field">
            <label htmlFor="methods">One per line</label>
            <textarea id="methods" name="methods" rows={9} required defaultValue={methods.join("\n")} />
            <span className="meta">Removing one doesn&apos;t change payments already recorded.</span>
          </div>
          <div>
            <button type="submit" className="btn">
              Save Payment Methods
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Numbering</p>
        <p className="meta">
          New quotes, jobs and invoices count up from here. Set these to carry on from Jobber&apos;s numbers.
        </p>
        <form action={saveNextNumbers} className="stack">
          <div className="form-grid">
            {numbers.map(({ kind, next }) => (
              <div key={kind} className="field">
                <label htmlFor={kind}>{NUMBER_LABELS[kind]}</label>
                <input id={kind} name={kind} type="number" step="1" min="1" required defaultValue={next} />
              </div>
            ))}
          </div>
          <div>
            <button type="submit" className="btn">
              Save Numbers
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
