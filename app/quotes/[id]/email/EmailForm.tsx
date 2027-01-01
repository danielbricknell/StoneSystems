"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import { SubmitButton } from "@/components/SubmitButton";
import type { EmailState } from "../../actions";

// The boxes keep what was typed when sending fails.
export function EmailForm({
  send,
  attempt,
  blocked,
  from,
  replyTo,
  children,
  ...start
}: {
  send: (state: EmailState, formData: FormData) => Promise<EmailState>;
  attempt: string;
  blocked: boolean;
  from: string;
  replyTo: string;
  to: string;
  subject: string;
  message: string;
  children: React.ReactNode;
}) {
  const [state, action] = useFormState(send, { attempt, error: null });
  const [typed, setTyped] = useState({ to: start.to, cc: "", subject: start.subject, message: start.message });
  const box = (name: keyof typeof typed) => ({
    id: name,
    name,
    value: typed[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { value } = event.target;
      setTyped((now) => ({ ...now, [name]: value }));
    },
  });

  return (
    <form action={action} className="card stack">
      {state.error && (
        <p className="notice notice-danger" role="alert">
          {state.error}
        </p>
      )}
      <div className="field">
        <label htmlFor="to">To</label>
        <input {...box("to")} required autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="cc">CC</label>
        <input {...box("cc")} autoComplete="off" />
        <span className="meta">Put a comma between two addresses.</span>
      </div>
      <div className="field">
        <label htmlFor="subject">Subject</label>
        <input {...box("subject")} required maxLength={200} />
      </div>
      <div className="field">
        <label htmlFor="message">Message</label>
        <textarea {...box("message")} required rows={14} />
        <span className="meta">A &quot;View Quote&quot; button goes below it, where the customer can read and approve the quote.</span>
      </div>
      <p className="meta">
        From {from || "—"}. Replies go to {replyTo}.
      </p>
      <div className="button-row">
        <SubmitButton disabled={blocked}>Send Email</SubmitButton>
        {children}
      </div>
    </form>
  );
}
