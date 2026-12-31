"use client";

import { useEffect, useState } from "react";
import { describeRepeat, weekdayOf } from "@/lib/recurrence";
import { BILLING_FREQUENCIES, BILLING_TYPES, invoicePlan, readBilling, type BillingFrequency, type JobBilling, type Term } from "@/lib/recurring-billing";
import { formatCalendarDate } from "@/lib/time";
import { RepeatFields, type RepeatValue } from "./RepeatFields";

const showDay = (day: string) => formatCalendarDate(day, { dateStyle: "medium" });

// How a recurring job is billed, with Jobber's choices. Sends `billing` as JSON.
export function BillingFields({ saved, term, onValid }: { saved: JobBilling; term: Term | null; onValid?: (ok: boolean) => void }) {
  const [type, setType] = useState(saved.type);
  const [frequency, setFrequency] = useState<BillingFrequency>(saved.frequency);
  const [custom, setCustom] = useState<RepeatValue>(
    saved.repeat ? { ...saved.repeat, every: String(saved.repeat.every) } : { every: "1", unit: "month", weekdays: [] },
  );
  const repeat = frequency === "custom" ? { every: Number(custom.every), unit: custom.unit, weekdays: custom.unit === "week" ? custom.weekdays : [] } : null;
  const billing = readBilling({ type, frequency, repeat });
  const ok = billing !== null;
  useEffect(() => onValid?.(ok), [ok, onValid]);
  const plan = billing && invoicePlan(billing, term);

  return (
    <>
      <input type="hidden" name="billing" value={JSON.stringify({ type, frequency, repeat })} />
      <fieldset className="choice-row">
        <legend>Billing type</legend>
        {BILLING_TYPES.map(({ value, label }) => (
          <label key={value} className="field-inline">
            <input type="radio" checked={type === value} onChange={() => setType(value)} /> {label}
          </label>
        ))}
      </fieldset>
      <p className="meta">{BILLING_TYPES.find(({ value }) => value === type)!.about}</p>
      <div className="field">
        <label htmlFor="billingFrequency">Invoicing frequency</label>
        <select
          id="billingFrequency"
          value={frequency}
          onChange={(event) => {
            const next = event.target.value as BillingFrequency;
            if (next === "custom" && term && custom.weekdays.length === 0) setCustom({ ...custom, weekdays: [weekdayOf(term.start)] });
            setFrequency(next);
          }}
        >
          {BILLING_FREQUENCIES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {frequency === "custom" && <RepeatFields id="billing-" value={custom} onChange={setCustom} />}
      {!ok ? (
        <p className="error-text" role="alert">
          Check how often this job is invoiced.
        </p>
      ) : (
        <p className="meta" aria-live="polite">
          {billing.repeat && term && `${describeRepeat({ start: term.start, repeat: billing.repeat })}. `}
          {plan
            ? `Total invoices: ${plan.count}. First ${showDay(plan.first)}, last ${showDay(plan.last)}.`
            : frequency === "visit"
              ? "You're reminded to invoice each time a visit is completed."
              : frequency === "close"
                ? "You're reminded to invoice once the job is completed."
                : frequency === "needed"
                  ? "You aren't reminded; create an invoice when you need one."
                  : null}
        </p>
      )}
    </>
  );
}
