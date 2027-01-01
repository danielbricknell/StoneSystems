"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Grouped like Jobber's Settings menu (gear → Settings).
const GROUPS = [
  {
    title: "Business management",
    links: [
      { href: "/settings/company", label: "Company Settings" },
      { href: "/settings/products-services", label: "Products & Services" },
      { href: "/settings/billing", label: "Billing & Taxes" },
    ],
  },
  {
    title: "Team organization",
    links: [
      { href: "/users", label: "Manage Team" },
      { href: "/settings/schedule", label: "Schedule" },
      { href: "/settings/timesheets", label: "Timesheets" },
      { href: "/settings/hub", label: "Employee Hub" },
      { href: "/settings/offline", label: "Offline Working" },
    ],
  },
  {
    title: "Customer communication",
    links: [{ href: "/settings/communication", label: "Emails" }],
  },
  {
    title: "Connected apps",
    links: [{ href: "/settings/quickbooks", label: "QuickBooks Online Integration" }],
  },
  {
    title: "Data",
    links: [
      { href: "/settings/backups", label: "Backups" },
      { href: "/settings/danger-zone", label: "Danger Zone" },
    ],
  },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav className="settings-nav" aria-label="Settings">
      <p className="settings-nav-title">Settings</p>
      {GROUPS.map((group) => (
        <div key={group.title} className="settings-nav-group">
          <p className="settings-nav-heading">{group.title}</p>
          <ul>
            {group.links.map((link) => {
              const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className={`settings-nav-link${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
