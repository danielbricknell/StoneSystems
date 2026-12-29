"use client";

import { useFormStatus } from "react-dom";

/** A form's button that can't be pressed again while the form is being saved. */
export function SubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn" disabled={pending}>
      {children}
    </button>
  );
}
