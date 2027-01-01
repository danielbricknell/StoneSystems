"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type FocusEvent, type MouseEvent } from "react";
import type { Access } from "@/lib/permission-rules";
import { CreateMenu } from "@/components/CreateMenu";
import { groupsFor, isActive, NewCount, svg } from "@/components/nav-items";

// Jobber-style left sidebar: grouped icon + label items that read as plain
// text at rest and become rounded buttons on hover; the current page is a
// raised white button. On desktop the arrow button at the bottom shrinks it
// to an icon-only rail (remembered per browser); on narrow screens it
// collapses behind a Menu toggle instead.

const COLLAPSED_KEY = "sidebar-collapsed";

export default function SidebarNav({ access, hub }: { access: Access; hub: { open: boolean; needs: number } }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // Floating name label shown beside an icon while the rail is collapsed
  // (Jobber-style). Fixed-positioned so the sidebar's scroll area can't clip it.
  const [tooltip, setTooltip] = useState<{ label: string; top: number; left: number } | null>(null);

  // Close the mobile drawer and any tooltip whenever the route changes.
  useEffect(() => {
    setOpen(false);
    setTooltip(null);
  }, [pathname]);

  // Restore the desktop collapsed/expanded choice.
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      // Storage blocked (private mode etc.) — just start expanded.
    }
  }, []);

  function showTooltip(label: string, event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) {
    if (!collapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({ label, top: rect.top + rect.height / 2, left: rect.right + 10 });
  }

  const hideTooltip = () => setTooltip(null);

  function toggleCollapsed() {
    setTooltip(null);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Not persisted; the toggle still works for this page view.
      }
      return next;
    });
  }

  const classes = ["sidebar"];
  if (open) classes.push("sidebar-open");
  if (collapsed) classes.push("sidebar-collapsed");

  return (
    <aside className={classes.join(" ")}>
      <div className="sidebar-head">
        <Link href="/" className="brand-logo">
          {/* eslint-disable-next-line @next/next/no-img-element -- small static assets */}
          {/* Both rendered; CSS picks the shield mark for the collapsed desktop rail. */}
          <img src="/logo.png" alt="Stone Systems" width={85} height={36} className="brand-full" />
          <img src="/icon.png" alt="" width={32} height={32} className="brand-mark" />
        </Link>
        <button
          type="button"
          className="sidebar-toggle"
          aria-expanded={open}
          aria-controls="sidebar-nav"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <nav id="sidebar-nav" className="sidebar-nav" aria-label="Main">
        <CreateMenu collapsed={collapsed} access={access} />
        {groupsFor(access, hub).map((group, i) => (
          <ul key={i} className="sidebar-group">
            {group.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`sidebar-link${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    onMouseEnter={(e) => showTooltip(item.label, e)}
                    onMouseLeave={hideTooltip}
                    onFocus={(e) => showTooltip(item.label, e)}
                    onBlur={hideTooltip}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {!!item.count && <NewCount count={item.count} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        ))}
      </nav>
      <button
        type="button"
        className="sidebar-collapse"
        onClick={toggleCollapsed}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? undefined : "Collapse sidebar"}
        onMouseEnter={(e) => showTooltip("Expand sidebar", e)}
        onMouseLeave={hideTooltip}
        onFocus={(e) => showTooltip("Expand sidebar", e)}
        onBlur={hideTooltip}
      >
        {svg(collapsed ? <path d="M5 12h14M13 6l6 6-6 6" /> : <path d="M19 12H5M11 6l-6 6 6 6" />)}
      </button>
      {collapsed && tooltip && (
        <div
          className="sidebar-tooltip"
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left }}
        >
          {tooltip.label}
        </div>
      )}
    </aside>
  );
}
