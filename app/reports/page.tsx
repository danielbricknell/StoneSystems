import Link from "next/link";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { REPORT_GROUPS } from "@/lib/reports/reports";

// Jobber's Reports page: every report under its heading. They show what
// everyone earns and owes, so they need the "view financials" permission.
export default async function ReportsPage() {
  await requirePermissionOrRedirect("view_financials", "/");
  const groups = REPORT_GROUPS.map(({ title, reports }) => ({
    title,
    links: reports.map((report) => ({ href: `/reports/${report.slug}`, title: report.title, about: report.about })),
  }));

  return (
    <main>
      <div className="page-header">
        <h1>Reports</h1>
      </div>
      <div className="report-groups">
        {[
          ...groups,
          {
            title: "Inventory reports",
            links: [{ href: "/inventory/stock-report", title: "Stock report", about: "Stock on hand and what it's worth" }],
          },
        ].map((group) => (
          <section key={group.title} className="card" aria-label={group.title}>
            <h2>{group.title}</h2>
            <ul className="report-links">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href}>
                    <strong>{link.title}</strong>
                    <span className="meta">{link.about}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
