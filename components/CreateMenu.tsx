"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Access } from "@/lib/permission-rules";
import { createItemsFor, icon } from "@/components/nav-items";

// "Create" at the top of the sidebar, as in Jobber: opens a small menu of new
// records. Fixed to the screen so the sidebar's scroll area can't clip it.
export function CreateMenu({ collapsed, access }: { collapsed: boolean; access: Access }) {
  const pathname = usePathname();
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const open = position !== null;

  useEffect(() => setPosition(null), [pathname]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setPosition(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPosition(null);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const items = createItemsFor(access);
  if (items.length === 0) return null;

  return (
    <div ref={rootRef} className="create-menu">
      <button
        ref={buttonRef}
        type="button"
        className="sidebar-link create-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={collapsed ? "Create" : undefined}
        title={collapsed ? "Create" : undefined}
        onClick={() => {
          if (open) return setPosition(null);
          const rect = buttonRef.current!.getBoundingClientRect();
          setPosition({ top: rect.top, left: rect.right + 8 });
        }}
      >
        <span className="create-icon">{icon("plus", 14)}</span>
        <span className="create-label">Create</span>
      </button>
      {position && (
        <div className="create-menu-list" role="menu" aria-label="Create" style={position}>
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              role="menuitem"
              className="create-menu-item"
              onClick={() => setPosition(null)}
            >
              {icon(item.icon, 22)}
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
