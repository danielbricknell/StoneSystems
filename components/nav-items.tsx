import { allows, inMenu, isOn, type Access, type Menu } from "@/lib/permission-rules";
import type { ReactNode } from "react";

// The app's pages and their icons, shared by the desktop sidebar, the phone
// tab bar along the bottom (as in Jobber's mobile app) and the More page.

export type NavItem = { href: string; label: string; icon: ReactNode; count?: number };

/** A number beside a menu item or tab: how many are new. */
export const NewCount = ({ count }: { count: number }) => (
  <span className="new-count" aria-label={`${count} new`}>
    {count > 99 ? "99+" : count}
  </span>
);

export const svg = (path: ReactNode, size = 18) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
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

const PATHS = {
  home: <path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10" />,
  schedule: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  requests: <path d="M4 13l2.5-8h11L20 13M4 13v6h16v-6M4 13h5l1 2h4l1-2h5" />,
  customers: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c1.8.8 3 2.6 3.5 5.2" />
    </>
  ),
  quotes: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 13h7M9 17h5" />
    </>
  ),
  jobs: <path d="M14.5 6.5a4 4 0 00-5.3 5.3L3.5 17.5l3 3 5.7-5.7a4 4 0 005.3-5.3l-2.5 2.5-2.5-.5-.5-2.5z" />,
  invoices: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M14 8.5c-.5-.8-1.3-1-2-1-1.2 0-2 .6-2 1.5 0 2 4 1 4 3 0 .9-.8 1.5-2 1.5-.8 0-1.6-.3-2-1M12 6.5v1M12 14.5v1" />
    </>
  ),
  payments: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="2" />
      <path d="M2.5 10h19M6.5 14.5h4" />
    </>
  ),
  expenses: (
    <>
      <path d="M5 3l2 1.5L9 3l2 1.5L13 3l2 1.5L17 3l2 1.5V21l-2-1.5L15 21l-2-1.5L11 21l-2-1.5L7 21l-2-1.5z" />
      <path d="M9 9h6M9 13h6" />
    </>
  ),
  time: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  inventory: (
    <>
      <path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z" />
      <path d="M3 7.5L12 12l9-4.5M12 12v9" />
    </>
  ),
  visits: (
    <>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  depots: <path d="M3 21V9l9-5 9 5v12M7 21v-7h10v7M7 17h10" />,
  vendors: (
    <>
      <path d="M2.5 6h11v11h-11zM13.5 10h4l4 4v3h-8" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17.5" cy="18" r="2" />
    </>
  ),
  reports: <path d="M4 20h16M7 16v-5M12 16V5M17 16V9" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l5 5" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="19" cy="12" r="1.2" fill="currentColor" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
    </>
  ),
  team: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.8-3.5 3.6-5.5 7-5.5s6.2 2 7 5.5" />
    </>
  ),
  hub: (
    <>
      <path d="M9 4.5H6.5A1.5 1.5 0 005 6v13.5A1.5 1.5 0 006.5 21h11a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H15" />
      <path d="M9 3h6v3.5H9zM9 13.5l2.2 2.2L15.5 11" />
    </>
  ),
  testing: <path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 006 21h12a1.7 1.7 0 001.5-2.5L14 9V3M7.5 15h9" />, // TESTING
  logout: <path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="M9 6l6 6-6 6" />,
};

export type IconName = keyof typeof PATHS;

export const icon = (name: IconName, size = 18) => svg(PATHS[name], size);

// Team and Settings live in the gear menu (top right), as in Jobber.
// What someone may not open isn't here, and the page itself sends them Home.
// `newNeeds`: how many needs are new in the Employee Hub (lib/hub.ts).
export function groupsFor(access: Access, newNeeds = 0): NavItem[][] {
  const item = (href: string, label: string, name: IconName, shown = true) => (shown ? [{ href, label, icon: icon(name) }] : []);
  return [
    [
      ...item("/", "Home", "home"),
      ...item("/schedule", "Schedule", "schedule", allows(access, "schedule", "view_own")),
      ...item("/visits", "My Visits", "visits", isOn(access, "visits")),
    ],
    [
      ...item("/customers", "Customers", "customers", inMenu(access, "customers") && allows(access, "customers", "view")),
      ...item("/service-requests", "Requests", "requests", inMenu(access, "requests")),
      ...item("/quotes", "Quotes", "quotes", inMenu(access, "quotes")),
      ...item("/jobs", "Jobs", "jobs", inMenu(access, "jobs")),
      ...item("/invoices", "Invoices", "invoices", inMenu(access, "invoices")),
      ...item("/payments", "Payments", "payments", isOn(access, "paymentsPage")),
    ],
    [
      ...item("/inventory", "Inventory", "inventory", isOn(access, "inventory")),
      ...item("/vendors", "Vendors", "vendors", isOn(access, "vendors")),
      ...item("/expenses", "Expenses", "expenses", allows(access, "expenses", "own")),
      ...item("/time", "Timesheets", "time", allows(access, "time", "own_timers")),
      ...item("/hub", "Employee Hub", "hub", isOn(access, "hubPage")).map((link) => ({ ...link, count: newNeeds })),
      ...item("/reports", "Reports", "reports", isOn(access, "reports")),
      ...item("/offices", "Offices", "depots", allows(access, "offices", "view")),
      ...item("/testing", "Testing", "testing", access.admin), // TESTING
    ],
  ].filter((group) => group.length > 0);
}

// What "Create" offers: the menu at the top of the sidebar on a computer, the
// round "+" button on a phone.
const CREATE_ITEMS: { href: string; label: string; icon: IconName; area: Menu }[] = [
  { href: "/customers/new", label: "Customer", icon: "customers", area: "customers" },
  { href: "/service-requests/new", label: "Request", icon: "requests", area: "requests" },
  { href: "/quotes/new", label: "Quote", icon: "quotes", area: "quotes" },
  { href: "/jobs/new", label: "Job", icon: "jobs", area: "jobs" },
  { href: "/invoices/new", label: "Invoice", icon: "invoices", area: "invoices" },
];

export const createItemsFor = (access: Access) => CREATE_ITEMS.filter(({ area }) => allows(access, area, "edit"));

// Jobber's mobile app tabs along the bottom of the screen. Everything else
// is under More.
export const MOBILE_TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/schedule", label: "Schedule", icon: "schedule" },
  { href: "/time", label: "Timesheet", icon: "time" },
  { href: "/search", label: "Search", icon: "search" },
  { href: "/more", label: "More", icon: "more" },
];

export function tabsFor(access: Access) {
  const open = groupsFor(access).flat().map((item) => item.href);
  return MOBILE_TABS.filter(({ href }) => href === "/search" || href === "/more" || open.includes(href));
}

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
