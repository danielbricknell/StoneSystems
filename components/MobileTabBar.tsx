"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MOBILE_TABS, icon, isActive, type IconName } from "@/components/nav-items";

// Phones only (CSS hides it on wider screens): the tab bar along the bottom
// of Jobber's mobile app (Home, Schedule, Timesheet, Search, More) and, on
// Home, its round "+" button that opens a "Create new" list.

const CREATE_ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: "/customers/new", label: "Customer", icon: "customers" },
  { href: "/quotes/new", label: "Quote", icon: "quotes" },
  { href: "/jobs/new", label: "Job", icon: "jobs" },
];

// The page that lights up a tab. Pages reached from More (Customers, Jobs,
// ...) light up More, as in Jobber.
function activeTab(pathname: string): string {
  const tab = MOBILE_TABS.find((t) => t.href !== "/more" && isActive(pathname, t.href));
  return tab ? tab.href : "/more";
}

export function MobileTabBar({ canCreate }: { canCreate: boolean }) {
  const pathname = usePathname();
  const [createOpen, setCreateOpen] = useState(false);
  const current = activeTab(pathname);

  useEffect(() => setCreateOpen(false), [pathname]);

  useEffect(() => {
    if (!createOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCreateOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [createOpen]);

  return (
    <>
      {canCreate && pathname === "/" && (
        <button
          type="button"
          className={`mobile-fab${createOpen ? " open" : ""}`}
          aria-label={createOpen ? "Close create menu" : "Create new"}
          aria-expanded={createOpen}
          aria-controls="mobile-create-sheet"
          onClick={() => setCreateOpen((v) => !v)}
        >
          {icon("plus", 26)}
        </button>
      )}

      {createOpen && (
        <>
          <div className="mobile-sheet-backdrop" onClick={() => setCreateOpen(false)} />
          <div id="mobile-create-sheet" className="mobile-sheet" role="dialog" aria-label="Create new">
            <p className="mobile-sheet-title">Create new</p>
            <ul className="mobile-list">
              {CREATE_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="mobile-list-item">
                    {icon(item.icon, 20)}
                    <span>{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      <nav className="mobile-tabbar" aria-label="Main">
        {MOBILE_TABS.map((tab) => {
          const active = current === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`mobile-tab${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              {icon(tab.icon, 22)}
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
