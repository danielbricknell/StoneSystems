"use client";

import { useState } from "react";
import { OWN_TERMS, TERMS_ENDS, TERMS_LIMITS, inDays, termsLabel, termsValue, type Terms } from "@/lib/payment-terms";

/** Payment terms, with Jobber's choices. `empty` is what choosing nothing means; without it something has to be chosen. */
export function TermsField({ value, choices, empty, label = "Payment terms" }: { value: Terms; choices: number[]; empty?: string; label?: string }) {
  const current = termsValue(value);
  const [chosen, setChosen] = useState(current);
  const days = value.termsDays === null || choices.includes(value.termsDays) ? choices : [...choices, value.termsDays].sort((a, b) => a - b);
  return (
    <>
      <div className="field">
        <label htmlFor="terms">{label}</label>
        <select id="terms" name="terms" value={chosen} required={empty === undefined} onChange={(event) => setChosen(event.target.value)}>
          {empty !== undefined && <option value="">{empty}</option>}
          {days.map((n) => (
            <option key={n} value={n}>
              {termsLabel(inDays(n))}
            </option>
          ))}
          {TERMS_ENDS.map((end) => (
            <option key={end.value} value={end.value}>
              {end.label}
            </option>
          ))}
          <option value={OWN_TERMS}>Other…</option>
        </select>
      </div>
      {chosen === OWN_TERMS && (
        <div className="field">
          <label htmlFor="ownTerms">Days until it&apos;s due *</label>
          <input id="ownTerms" name="ownTerms" type="number" step="1" min={TERMS_LIMITS.min} max={TERMS_LIMITS.max} required autoFocus />
        </div>
      )}
    </>
  );
}
