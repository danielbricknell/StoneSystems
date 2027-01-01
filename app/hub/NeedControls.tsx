"use client";

import { useEffect, useState, useTransition } from "react";
import { useFormState } from "react-dom";
import { NEED_STATUSES, STATUS_LABELS, type Status } from "@/lib/needs";
import { SmallSubmit, START, type Action } from "./ActionButton";

/** Saves as soon as another status is chosen. */
export function NeedStatus({ action, status, what }: { action: Action; status: Status; what: string }) {
  const [{ problem, saved }, run] = useFormState(action, START);
  return (
    <form action={run} className="tool-action">
      {/* Keyed so the box always shows the real status, also when a change was refused. */}
      <select
        key={`${status}:${saved}`}
        name="status"
        defaultValue={status}
        aria-label={`Status of ${what}`}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      >
        {NEED_STATUSES.map((value) => (
          <option key={value} value={value}>
            {STATUS_LABELS[value]}
          </option>
        ))}
      </select>
      {problem && <span role="alert" className="error-text">{problem}</span>}
    </form>
  );
}

export function NeedReply({ action, reply }: { action: Action; reply: string | null }) {
  const [open, setOpen] = useState(false);
  const [{ problem, saved }, run] = useFormState(action, START);
  useEffect(() => setOpen(false), [saved]);
  if (!open) {
    return (
      <button type="button" className="btn-text" onClick={() => setOpen(true)}>
        {reply ? "Edit reply" : "Reply"}
      </button>
    );
  }
  return (
    <form action={run} className="need-reply-form">
      <label className="field">
        <span>Message they will see</span>
        <textarea name="reply" rows={2} maxLength={1000} defaultValue={reply ?? ""} autoFocus />
      </label>
      {problem && <span role="alert" className="error-text">{problem}</span>}
      <div className="button-row">
        <SmallSubmit label="Save Reply" secondary={false} />
        <button type="button" className="btn btn-secondary btn-small" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Asks once more, then deletes. `action` returns why it couldn't, if so. */
export function ConfirmNeed({ action, label, question }: { action: () => Promise<string | null>; label: string; question: string }) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!asking) {
    return (
      <span className="tool-action">
        <button type="button" className="btn-text btn-text-danger" onClick={() => setAsking(true)}>
          {label}
        </button>
        {problem && <span role="alert" className="error-text">{problem}</span>}
      </span>
    );
  }
  return (
    <span className="confirm-inline">
      <span role="alert">{question}</span>
      <button
        type="button"
        className="btn btn-destructive btn-small"
        disabled={pending}
        autoFocus
        onClick={() =>
          start(async () => {
            setProblem(await action());
            setAsking(false);
          })
        }
      >
        {label}
      </button>
      <button type="button" className="btn btn-secondary btn-small" disabled={pending} onClick={() => setAsking(false)}>
        Keep it
      </button>
    </span>
  );
}
