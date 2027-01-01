"use client";

import { useFormState, useFormStatus } from "react-dom";
import type { FormResult } from "./actions";

export type Action = (last: FormResult, formData: FormData) => Promise<FormResult>;
export const START: FormResult = { problem: null, saved: 0 };

/**
 * useFormState that keeps what was typed when there's no signal, instead of
 * showing an error page. Next's own errors (a redirect, for one) have a digest.
 */
export function useHubForm(action: Action) {
  return useFormState(async (last: FormResult, formData: FormData): Promise<FormResult> => {
    try {
      return await action(last, formData);
    } catch (error) {
      if (error instanceof Error && "digest" in error) throw error;
      return { ...last, problem: "Couldn't tell if that was saved. Try again when you have signal." };
    }
  }, START);
}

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
  const [{ problem }, run] = useHubForm(action);
  return (
    <form action={run} className="tool-action">
      {from && <input type="hidden" name="from" value={from} />}
      <SmallSubmit label={label} secondary={secondary} />
      {problem && <span role="alert" className="error-text">{problem}</span>}
    </form>
  );
}
