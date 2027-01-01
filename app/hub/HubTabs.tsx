"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/hub/tools", label: "Tools" },
  { href: "/hub/company-tools", label: "Company Tools" },
];

export function HubTabs() {
  const pathname = usePathname();
  return (
    <nav className="tab-bar" aria-label="Employee Hub">
      {TABS.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <Link key={href} href={href} className={`tab-link${active ? " tab-link-active" : ""}`} aria-current={active ? "page" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
