"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

// A button that asks once more before doing something that can't be undone.
export function ConfirmButton({
  action,
  label,
  question,
  confirmLabel = "Delete",
  className = "btn-danger",
}: {
  action: () => void | Promise<void>;
  label: string;
  question: string;
  confirmLabel?: string;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={className} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <form action={action} className="confirm-inline">
      <span role="alert">{question}</span>
      <ConfirmSubmit label={confirmLabel} />
      <button type="button" className="btn btn-secondary btn-small" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </form>
  );
}

function ConfirmSubmit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-destructive btn-small" disabled={pending} autoFocus>
      {pending ? "Working…" : label}
    </button>
  );
}
