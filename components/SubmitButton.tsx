"use client";

import { useFormStatus } from "react-dom";

/** A form's button that can't be pressed again while the form is being saved. */
export function SubmitButton({ children, disabled = false }: { children: React.ReactNode; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn" disabled={pending || disabled}>
      {children}
    </button>
  );
}
