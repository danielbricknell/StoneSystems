"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { NewCount } from "@/components/nav-items";

const TABS = [
  { href: "/hub/tasks", label: "Tasks", person: true },
  { href: "/hub/supplies", label: "Truck Supplies", person: true },
  { href: "/hub/tools", label: "Tools", person: true },
  { href: "/hub/company-tools", label: "Company Tools" },
  { href: "/hub/needs", label: "Things I Need" },
  { href: "/hub/team-needs", label: "Team Needs", managers: true },
  { href: "/hub/team", label: "Team", managers: true },
];

export function HubTabs({ manages, newNeeds }: { manages: boolean; newNeeds: number }) {
  const pathname = usePathname();
  // Whoever is chosen in "Showing" stays chosen between the tabs that have it.
  const show = useSearchParams().get("show");
  const showing = TABS.some((tab) => tab.person && tab.href === pathname) ? show : null;
  return (
    <nav className="tab-bar" aria-label="Employee Hub">
      {TABS.filter((tab) => manages || !tab.managers).map(({ href, label, person }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={person && showing ? `${href}?show=${encodeURIComponent(showing)}` : href}
            className={`tab-link${active ? " tab-link-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {label}
            {href === "/hub/team-needs" && newNeeds > 0 && <NewCount count={newNeeds} />}
          </Link>
        );
      })}
    </nav>
  );
}
