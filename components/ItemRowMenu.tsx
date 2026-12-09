"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// The "…" menu at the end of an inventory row, like Jobber's Pricebook row
// menu (Duplicate / Delete). Items are never deleted here: QuickBooks can't
// delete items either, so the second action is Make inactive / Reactivate.
export function ItemRowMenu({
  itemId,
  itemName,
  active,
  toggleActive,
}: {
  itemId: string;
  itemName: string;
  active: boolean;
  toggleActive: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  // The list sits in a horizontally scrolling box that would clip a normal
  // dropdown, so the menu is fixed to the screen just below the button.
  const [position, setPosition] = useState<{ top: number; right: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function close() {
      setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <div className="row-menu" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className="row-menu-button"
        aria-label={`More actions for ${itemName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          const rect = buttonRef.current?.getBoundingClientRect();
          if (rect) setPosition({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
          setOpen((v) => !v);
        }}
      >
        …
      </button>
      {open && position && (
        <div className="row-menu-list" role="menu" style={{ top: position.top, right: position.right }}>
          <Link href={`/inventory/new?from=${itemId}`} className="row-menu-item" role="menuitem">
            Duplicate
          </Link>
          <form action={toggleActive} onSubmit={() => setOpen(false)}>
            <button type="submit" className="row-menu-item" role="menuitem">
              {active ? "Make inactive" : "Reactivate"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
