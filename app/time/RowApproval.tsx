"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

// Approve, Looks right or Undo approval on one time entry. The page stays
// where it is; the row updates in place.
export function RowApproval({
  action,
  label,
  primary = false,
}: {
  action: () => Promise<{ changed: boolean }>;
  label: string;
  primary?: boolean;
}) {
  const [changed, setChanged] = useState(false);
  return (
    <form action={async () => setChanged((await action()).changed)}>
      <Submit label={label} primary={primary} />
      {changed && (
        <span className="meta row-changed" role="alert">
          This entry just changed. Check it, then approve again.
        </span>
      )}
    </form>
  );
}

function Submit({ label, primary }: { label: string; primary: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={primary ? "btn btn-small" : "btn-text"} disabled={pending}>
      {label}
    </button>
  );
}
