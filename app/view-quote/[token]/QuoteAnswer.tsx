"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import { SubmitButton } from "@/components/SubmitButton";
import { money, unitMoney } from "@/lib/money";
import type { QuoteApprovalSettings } from "@/lib/settings";
import { countedLines, totalsFooter, totalsFor, type Pricing } from "@/lib/totals";

type Line = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  taxable: boolean;
  optional: boolean;
  selected: boolean;
};
type State = { error: string | null };

// The lines, where optional ones can be chosen, and below them the customer's answer.
export function QuoteAnswer({
  answer,
  open,
  rules,
  notes,
  lines,
  pricing,
}: {
  answer: (state: State, formData: FormData) => Promise<State>;
  open: boolean;
  rules: QuoteApprovalSettings;
  notes: string | null;
  lines: Line[];
  pricing: Pricing;
}) {
  const [state, action] = useFormState(answer, { error: null });
  const [chosen, setChosen] = useState(() => new Set(lines.filter((line) => line.optional && line.selected).map((line) => line.id)));
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");

  const now = lines.map((line) => ({ ...line, selected: !line.optional || chosen.has(line.id) }));
  // A copied tax only fits the lines it was copied with.
  const same = now.every((line, i) => line.selected === (lines[i]!.selected || !lines[i]!.optional));
  const terms = same ? pricing : { ...pricing, taxAmount: null };
  const totals = totalsFor(countedLines(now), terms);

  return (
    <form action={action}>
      {/* Not once it's answered: a second click on Approve finds it done already. */}
      {open && state.error && (
        <p className="notice notice-danger" role="alert">
          {state.error}
        </p>
      )}
      <div className="card">
        <p className="section-title">Product / Service</p>
        {/* Two columns, so the prices are always in view on a phone. */}
        <table className="quote-lines">
          <thead>
            <tr>
              <th>Line item</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {now.map((line) => (
              <tr key={line.id} className={line.selected ? undefined : "line-left-out"}>
                <td className="cell-text pre-line">
                  {line.optional && open ? (
                    <label className="field-inline">
                      <input
                        type="checkbox"
                        name="chosen"
                        value={line.id}
                        checked={line.selected}
                        onChange={() =>
                          setChosen((before) => {
                            const after = new Set(before);
                            if (!after.delete(line.id)) after.add(line.id);
                            return after;
                          })
                        }
                      />
                      <span>{line.description}</span>
                    </label>
                  ) : (
                    line.description
                  )}
                  <div className="row-sub">
                    {line.quantity} × {unitMoney(line.unitPrice)}
                  </div>
                  {line.optional && <div className="row-sub">{line.selected ? "Optional" : "Optional, not included"}</div>}
                </td>
                <td className="num">{money(line.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {totalsFooter(totals, terms).map((row) => (
              <tr key={row.label}>
                <td className="num">{row.strong ? <strong>{row.label}</strong> : row.label}</td>
                <td className="num">{row.strong ? <strong>{row.value}</strong> : row.value}</td>
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
      {notes && (
        <div className="card">
          <p className="pre-line">{notes}</p>
        </div>
      )}
      {open && (
        <div className="card stack no-print">
          {/* What they saw: if it was changed meanwhile, they're asked to look again. */}
          <input type="hidden" name="total" value={totals.total.toFixed(2)} />
          <input type="hidden" name="kind" value={asking ? "changes" : "approved"} />
          {asking ? (
            <div className="field">
              <label htmlFor="message">What would you like changed?</label>
              <textarea id="message" name="message" rows={4} required maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </div>
          ) : (
            rules.requireSignature && (
              <div className="field">
                <label htmlFor="name">Type your full name to sign</label>
                <input id="name" name="name" required maxLength={200} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                <span className="meta">By approving, you accept this quote for {money(totals.total)}.</span>
              </div>
            )
          )}
          <div className="button-row">
            <SubmitButton>{asking ? "Send Request" : "Approve"}</SubmitButton>
            {asking ? (
              <button type="button" className="btn btn-secondary" onClick={() => setAsking(false)}>
                Cancel
              </button>
            ) : (
              rules.allowChanges && (
                <button type="button" className="btn btn-secondary" onClick={() => setAsking(true)}>
                  Request Changes
                </button>
              )
            )}
          </div>
        </div>
      )}
    </form>
  );
}
