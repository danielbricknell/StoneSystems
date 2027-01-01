"use client";

import Link from "next/link";
import { useFormState, useFormStatus } from "react-dom";
import { START, type Action } from "../ActionButton";

const CHECK = (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);

function Tick({ label, done }: { label: string; done: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`task-tick${done ? " is-done" : ""}`} aria-label={label} title={label} disabled={pending}>
      {CHECK}
    </button>
  );
}

/** The circle in front of a task. With a checklist it opens that instead. */
export function TickButton({ action, title, done, checklist }: { action: Action; title: string; done: boolean; checklist?: string }) {
  const [{ problem }, run] = useFormState(action, START);
  if (checklist && !done) {
    return (
      <Link href={checklist} className="task-tick" aria-label={`Open the checklist: ${title}`}>
        {CHECK}
      </Link>
    );
  }
  return (
    <form action={run} className="task-tick-form">
      <Tick label={`${done ? "Mark not done" : "Mark done"}: ${title}`} done={done} />
      {problem && <span role="alert" className="error-text">{problem}</span>}
    </form>
  );
}
