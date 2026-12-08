"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type FocusEvent, type MouseEvent, type ReactNode } from "react";

// Jobber-style left sidebar: grouped icon + label items that read as plain
// text at rest and become rounded buttons on hover; the current page is a
// raised white button. On desktop the arrow button at the bottom shrinks it
// to an icon-only rail (remembered per browser); on narrow screens it
// collapses behind a Menu toggle instead.

const COLLAPSED_KEY = "sidebar-collapsed";

type NavItem = { href: string; label: string; icon: ReactNode };

const svg = (path: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
);

const ICONS = {
  home: svg(<path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10" />),
  schedule: svg(
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>,
  ),
  requests: svg(<path d="M4 13l2.5-8h11L20 13M4 13v6h16v-6M4 13h5l1 2h4l1-2h5" />),
  customers: svg(
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c1.8.8 3 2.6 3.5 5.2" />
    </>,
  ),
  quotes: svg(
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 13h7M9 17h5" />
    </>,
  ),
  jobs: svg(<path d="M14.5 6.5a4 4 0 00-5.3 5.3L3.5 17.5l3 3 5.7-5.7a4 4 0 005.3-5.3l-2.5 2.5-2.5-.5-.5-2.5z" />),
  invoices: svg(
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M14 8.5c-.5-.8-1.3-1-2-1-1.2 0-2 .6-2 1.5 0 2 4 1 4 3 0 .9-.8 1.5-2 1.5-.8 0-1.6-.3-2-1M12 6.5v1M12 14.5v1" />
    </>,
  ),
  time: svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>,
  ),
  inventory: svg(
    <>
      <path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z" />
      <path d="M3 7.5L12 12l9-4.5M12 12v9" />
    </>,
  ),
  depots: svg(<path d="M3 21V9l9-5 9 5v12M7 21v-7h10v7M7 17h10" />),
  settings: svg(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
    </>,
  ),
  team: svg(
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1-4 4.2-6 8-6s7 2 8 6" />
    </>,
  ),
};

function groupsFor(isFieldTech: boolean, isAdmin: boolean): NavItem[][] {
  if (isFieldTech) {
    return [
      [
        { href: "/", label: "Home", icon: ICONS.home },
        { href: "/schedule", label: "Schedule", icon: ICONS.schedule },
      ],
      [
        { href: "/jobs", label: "Jobs", icon: ICONS.jobs },
        { href: "/time", label: "Timesheets", icon: ICONS.time },
      ],
    ];
  }
  return [
    [
      { href: "/", label: "Home", icon: ICONS.home },
      { href: "/schedule", label: "Schedule", icon: ICONS.schedule },
    ],
    [
      { href: "/customers", label: "Customers", icon: ICONS.customers },
      { href: "/service-requests", label: "Requests", icon: ICONS.requests },
      { href: "/quotes", label: "Quotes", icon: ICONS.quotes },
      { href: "/jobs", label: "Jobs", icon: ICONS.jobs },
      { href: "/invoices", label: "Invoices", icon: ICONS.invoices },
    ],
    [
      { href: "/inventory", label: "Inventory", icon: ICONS.inventory },
      { href: "/time", label: "Timesheets", icon: ICONS.time },
      { href: "/depots", label: "Depots", icon: ICONS.depots },
      ...(isAdmin
        ? [
            { href: "/users", label: "Team", icon: ICONS.team },
            { href: "/settings", label: "Settings", icon: ICONS.settings },
          ]
        : []),
    ],
  ];
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function SidebarNav({
  isFieldTech,
  isAdmin,
}: {
  isFieldTech: boolean;
  isAdmin: boolean;
}) {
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
        {groupsFor(isFieldTech, isAdmin).map((group, i) => (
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
