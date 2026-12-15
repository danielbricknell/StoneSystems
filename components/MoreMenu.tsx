"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Jobber's "More" button: a menu of the less common actions on a record.
// Closes on a click outside, on Escape, and after choosing something.
export function MoreMenu({ label = "More", children }: { label?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <details
      ref={ref}
      className="more-menu"
      onSubmit={() => {
        if (ref.current) ref.current.open = false;
      }}
      onClick={(event) => {
        if (ref.current && (event.target as HTMLElement).closest("a")) ref.current.open = false;
      }}
    >
      <summary className="btn btn-secondary more-summary">
        {label === "More" && <span aria-hidden="true">••• </span>}
        {label}
      </summary>
      <div className="more-menu-list more-menu-right">{children}</div>
    </details>
  );
}
