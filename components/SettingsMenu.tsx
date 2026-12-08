"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logout } from "@/app/logout/actions";

// The gear in the top-right corner, as in Jobber: opens a menu with who's
// signed in, Settings and Manage Team (admins), and Log Out.
export function SettingsMenu({
  fullName,
  email,
  roleName,
  isAdmin,
}: {
  fullName: string;
  email: string;
  roleName: string;
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close when navigating somewhere.
  useEffect(() => setOpen(false), [pathname]);

  // Close on a click outside or Escape (returning focus to the gear).
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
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

  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

  return (
    <div className="settings-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`icon-button${open ? " active" : ""}`}
        aria-label="Open settings menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
        </svg>
      </button>

      {open && (
        <div className="account-menu" role="menu" aria-label="Settings menu">
          <div className="account-menu-header">
            <span className="avatar" aria-hidden="true">
              {initials}
            </span>
            <span className="account-menu-who">
              <strong>{fullName}</strong>
              <span title={email}>{email}</span>
              <span className="meta">{roleName}</span>
            </span>
          </div>
          {isAdmin && (
            <>
              <Link href="/settings" role="menuitem" className="account-menu-item">
                Settings
              </Link>
              <Link href="/users" role="menuitem" className="account-menu-item">
                Manage Team
              </Link>
            </>
          )}
          <div className="account-menu-divider" />
          <form action={logout}>
            <button type="submit" role="menuitem" className="account-menu-item">
              Log Out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
