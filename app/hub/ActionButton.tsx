"use client";

import { useFormState, useFormStatus } from "react-dom";
import type { FormResult } from "./actions";

export type Action = (last: FormResult, formData: FormData) => Promise<FormResult>;
export const START: FormResult = { problem: null, saved: 0 };

export function SmallSubmit({ label, secondary }: { label: string; secondary: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`btn btn-small${secondary ? " btn-secondary" : ""}`} disabled={pending}>
      {label}
    </button>
  );
}

/** A button that does one thing, and says so beside it when it can't. `from`: who the tool is signed back in from. */
export function ActionButton({ action, label, from, secondary = false }: { action: Action; label: string; from?: string; secondary?: boolean }) {
  const [{ problem }, run] = useFormState(action, START);
  return (
    <form action={run} className="tool-action">
      {from && <input type="hidden" name="from" value={from} />}
      <SmallSubmit label={label} secondary={secondary} />
      {problem && <span role="alert" className="error-text">{problem}</span>}
    </form>
  );
}
