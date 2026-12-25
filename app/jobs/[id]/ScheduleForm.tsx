"use client";

import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { money } from "@/lib/money";
import { SCHEDULE_LIMITS, leftToSchedule, scheduleProblem, shareOut, type ScheduleInput } from "@/lib/payment-schedule";

type SplitBy = ScheduleInput["splitBy"];
type Row = { id: string; name: string; total: number; percent: number; invoiceNumber: number | null };
type Draft = { key: string; id: string | null; name: string; value: string };

const inCents = (n: number) => Math.round(n * 100);

// Sets up or changes a job's payment schedule: split by % or $, with the
// payments already invoiced locked. They have to add up to the job's total.
export function ScheduleForm({
  jobTotal,
  billed,
  rows,
  splitBy: savedSplitBy,
  defaults,
  save,
  remove,
}: {
  jobTotal: number;
  billed: number;
  rows: Row[];
  splitBy: SplitBy;
  defaults: { split: number[]; name: string };
  save: (input: ScheduleInput) => Promise<string | null>;
  remove: () => Promise<void>;
}) {
  const isNew = rows.length === 0;
  const invoiced = rows.filter((row) => row.invoiceNumber !== null);
  const [open, setOpen] = useState(false);
  const [splitBy, setSplitBy] = useState<SplitBy>(savedSplitBy);
  const [payments, setPayments] = useState<Draft[]>([]);
  const [added, setAdded] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const left = leftToSchedule(splitBy, jobTotal, billed);
  const sum = payments.reduce((total, p) => total + inCents(Number(p.value) || 0), 0) / 100;
  const show = (n: number) => (splitBy === "percent" ? `${n}%` : money(n));

  // The % or $ of each payment, sharing out exactly what's left.
  const valuesFor = (by: SplitBy, weights: number[]) =>
    shareOut(leftToSchedule(by, jobTotal, billed), weights.map((percent) => ({ percent, amount: null }))).map(String);

  function start(withExtra: boolean) {
    const base = isNew
      ? defaults.split.map((weight, i) => ({ id: null, name: `${defaults.name} ${i + 1}`, weight }))
      : rows.filter((row) => row.invoiceNumber === null).map(({ id, name, total }) => ({ id, name, weight: total }));
    const values = valuesFor(savedSplitBy, base.map((p) => p.weight));
    const list: Draft[] = base.map(({ id, name }, i) => ({ key: id ?? `start-${i}`, id, name, value: values[i]! }));
    // A payment added when nothing's open takes whatever isn't billed yet.
    const rest = leftToSchedule(savedSplitBy, jobTotal, billed);
    if (withExtra) list.push(blank(list.length, list.length === 0 && rest > 0 ? String(rest) : ""));
    setSplitBy(savedSplitBy);
    setPayments(list);
    setError(null);
    setOpen(true);
  }

  function blank(openCount: number, value = ""): Draft {
    setAdded((n) => n + 1);
    return { key: `new-${added}`, id: null, name: `${defaults.name} ${invoiced.length + openCount + 1}`, value };
  }

  function changeSplit(by: SplitBy) {
    if (by === splitBy) return;
    const values = valuesFor(by, payments.map((p) => Number(p.value) || 0));
    setPayments(payments.map((p, i) => ({ ...p, value: Number(p.value) ? values[i]! : p.value })));
    setSplitBy(by);
  }

  const change = (key: string, part: Partial<Draft>) =>
    setPayments(payments.map((p) => (p.key === key ? { ...p, ...part } : p)));

  function submit() {
    const input: ScheduleInput = {
      splitBy,
      payments: payments.map(({ id, name, value }) => ({ id, name, value: value.trim() ? Number(value) : 0 })),
    };
    const problem = scheduleProblem(input, jobTotal, billed);
    setError(problem);
    if (problem) return;
    startSaving(async () => {
      try {
        const refused = await save(input);
        if (refused) setError(refused);
        else setOpen(false);
      } catch {
        setError("The schedule wasn't saved. Try again.");
      }
    });
  }

  if (!open) {
    return (
      <div className="button-row">
        {isNew ? (
          <button type="button" className="btn btn-secondary" onClick={() => start(false)}>
            Split into multiple invoices
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => start(true)}>
              Add Invoice to Payment Schedule
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => start(false)}>
              Edit Payment Schedule
            </button>
            {invoiced.length === 0 && (
              <ConfirmButton
                action={remove}
                label="Remove Payment Schedule"
                confirmLabel="Remove"
                question="Remove the payment schedule? The job is then billed with one invoice."
              />
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <form
      className="stack divider-top"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p className="section-title">
        {isNew ? "Split into multiple invoices with a payment schedule" : "Edit payment schedule"}
      </p>
      <fieldset className="schedule-split">
        <legend>Split payments by</legend>
        {(["percent", "amount"] as const).map((by) => (
          <label key={by} className="field-inline">
            <input type="radio" name="splitBy" checked={splitBy === by} onChange={() => changeSplit(by)} />{" "}
            {by === "percent" ? "%" : "$"}
          </label>
        ))}
      </fieldset>
      {invoiced.length > 0 && (
        <div className="meta">
          Already invoiced, so it can&apos;t be changed here:
          {invoiced.map((row) => (
            <div key={row.id}>
              {row.name}: {row.percent}% ({money(row.total)}), invoice #{row.invoiceNumber}
            </div>
          ))}
        </div>
      )}
      {payments.map((payment) => (
        <div key={payment.key} className="schedule-row">
          <div className="field">
            <label htmlFor={`name-${payment.key}`}>Description</label>
            <input
              id={`name-${payment.key}`}
              value={payment.name}
              maxLength={SCHEDULE_LIMITS.nameLength}
              onChange={(event) => change(payment.key, { name: event.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor={`value-${payment.key}`}>{splitBy === "percent" ? "Percentage" : "Amount ($)"}</label>
            <input
              id={`value-${payment.key}`}
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={payment.value}
              onChange={(event) => change(payment.key, { value: event.target.value })}
            />
          </div>
          <button
            type="button"
            className="btn-danger"
            aria-label={`Remove ${payment.name}`}
            onClick={() => setPayments(payments.filter((p) => p.key !== payment.key))}
          >
            Remove
          </button>
        </div>
      ))}
      <div>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={payments.length >= SCHEDULE_LIMITS.payments}
          onClick={() => {
            const rest = (inCents(left) - inCents(sum)) / 100;
            setPayments([...payments, blank(payments.length, rest > 0 ? String(rest) : "")]);
          }}
        >
          Add Invoice to Payment Schedule
        </button>
      </div>
      <p className="meta" aria-live="polite">
        Adds up to {show(sum)} of the {show(left)} {invoiced.length > 0 ? "not invoiced yet" : "to invoice"}
        {splitBy === "percent" && ` (${money(jobTotal - billed)})`}.
      </p>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="button-row">
        <button type="submit" className="btn" disabled={saving}>
          {saving ? "Saving…" : "Save Payment Schedule"}
        </button>
        <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
