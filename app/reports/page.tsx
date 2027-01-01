import Link from "next/link";
import { maySeeReport, REPORT_GROUPS } from "@/lib/reports/reports";
import { getAccess, pageOn } from "@/lib/permissions";
import { isOn } from "@/lib/permission-rules";

// Jobber's Reports page: every report under its heading. They show what
// everyone earns and owes, so they need the Reports permission.
export default async function ReportsPage() {
  const session = await pageOn("reports");
  const access = await getAccess(session.userId);
  const groups = REPORT_GROUPS.map(({ title, reports }) => ({
    title,
    links: reports.filter((report) => maySeeReport(access, report.slug)).map((report) => ({ href: `/reports/${report.slug}`, title: report.title, about: report.about })),
  }));

  return (
    <main>
      <div className="page-header">
        <h1>Reports</h1>
      </div>
      <div className="report-groups">
        {[
          ...groups,
          isOn(access, "inventory") && isOn(access, "jobCosting") && {
            title: "Inventory reports",
            links: [{ href: "/inventory/stock-report", title: "Stock report", about: "Stock on hand and what it's worth" }],
          },
        ].map((group) => group && group.links.length > 0 && (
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
