"use client";

import { useState, useTransition, type MouseEvent } from "react";

// Completes or closes a job. With visits that aren't completed it first asks,
// as Jobber does, whether to complete or remove them.
export function FinishJobButton({
  label,
  className,
  openVisits,
  finish,
}: {
  label: string;
  className: string;
  openVisits: number;
  finish: (openVisits?: "complete" | "remove") => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const go = (event: MouseEvent, what?: "complete" | "remove") => {
    const menu = event.currentTarget.closest("details"); // when it's in the More menu
    start(async () => {
      await finish(what);
      setAsking(false);
      if (menu) menu.open = false;
    });
  };

  if (!asking) {
    return (
      <button type="button" className={className} disabled={busy} onClick={(event) => (openVisits > 0 ? setAsking(true) : go(event))}>
        {label}
      </button>
    );
  }
  const them = openVisits === 1 ? "it" : "them";
  return (
    <div className="confirm-inline">
      <span role="alert">
        {openVisits === 1 ? "1 visit isn't" : `${openVisits} visits aren't`} completed. What should happen to {them}?
      </span>
      <button type="button" className="btn btn-small" disabled={busy} onClick={(event) => go(event, "complete")}>
        Complete {them}
      </button>
      <button type="button" className="btn btn-destructive btn-small" disabled={busy} onClick={(event) => go(event, "remove")}>
        Remove {them}
      </button>
      <button type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={() => setAsking(false)}>
        Cancel
      </button>
    </div>
  );
}
