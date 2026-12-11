import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { isFieldTechRole } from "@/lib/roles";
import {
  addCalendarDays,
  businessDateString,
  formatCalendarDate,
  formatInZone,
  formatTime,
  startOfBusinessDay,
} from "@/lib/time";

// Home, laid out like Jobber's: a greeting, the Workflow cards (requests,
// quotes, jobs, invoices that need attention) and today's visits.

function greeting(now: Date): string {
  const hour = Number(formatInZone(now, { hour: "numeric", hourCycle: "h23" }));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function money(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type WorkflowCard = {
  title: string;
  href: string;
  count: number;
  label: string;
  amount?: string;
  details: string[];
};

export default async function HomePage() {
  const session = await requireSession();
  const isFieldTech = isFieldTechRole(session.roleName);
  const canSeeMoney = await hasPermission(session.userId, "view_financials");

  const now = new Date();
  const today = businessDateString(now);
  const dayStart = startOfBusinessDay(today);
  const dayEnd = startOfBusinessDay(addCalendarDays(today, 1));

  const visits = await prisma.appointment.findMany({
    where: {
      startTime: { lt: dayEnd },
      endTime: { gt: dayStart },
      ...(isFieldTech ? { userId: session.userId } : {}),
    },
    orderBy: { startTime: "asc" },
    include: { user: true, job: { include: { customer: true, property: true } } },
  });

  let cards: WorkflowCard[] = [];
  if (!isFieldTech) {
    const [
      newRequests,
      acceptedQuotes,
      draftQuotes,
      jobsToInvoice,
      activeJobs,
      awaitingPayment,
      draftInvoices,
    ] = await Promise.all([
      prisma.serviceRequest.count({ where: { status: "new" } }),
      prisma.quote.aggregate({ where: { status: "accepted" }, _count: true, _sum: { total: true } }),
      prisma.quote.count({ where: { status: "draft" } }),
      prisma.job.count({ where: { status: "completed" } }),
      prisma.job.count({ where: { status: { in: ["scheduled", "in_progress"] } } }),
      prisma.invoice.aggregate({
        where: { status: { in: ["sent", "overdue"] } },
        _count: true,
        _sum: { total: true },
      }),
      prisma.invoice.count({ where: { status: "draft" } }),
    ]);

    cards = [
      {
        title: "Requests",
        href: "/service-requests",
        count: newRequests,
        label: "New",
        details: [],
      },
      {
        title: "Quotes",
        href: "/quotes",
        count: acceptedQuotes._count,
        label: "Accepted",
        amount: canSeeMoney ? money(acceptedQuotes._sum.total?.toNumber() ?? 0) : undefined,
        details: [`Draft (${draftQuotes})`],
      },
      {
        title: "Jobs",
        href: "/jobs",
        count: jobsToInvoice,
        label: "Requires invoicing",
        details: [`Active (${activeJobs})`],
      },
    ];
    if (canSeeMoney) {
      cards.push({
        title: "Invoices",
        href: "/invoices",
        count: awaitingPayment._count,
        label: "Awaiting payment",
        amount: money(awaitingPayment._sum.total?.toNumber() ?? 0),
        details: [`Draft (${draftInvoices})`],
      });
    }
  }

  const firstName = session.fullName.split(" ")[0] || session.fullName;

  return (
    <main>
      <p className="meta">{formatCalendarDate(today, { weekday: "long", month: "long", day: "numeric" })}</p>
      <div className="page-header">
        <h1>
          {greeting(now)}, {firstName}
        </h1>
      </div>

      {cards.length > 0 && (
        <section aria-labelledby="workflow-heading">
          <h2 id="workflow-heading" className="home-heading">
            Workflow
          </h2>
          <div className="workflow-grid">
            {cards.map((card) => (
              <Link key={card.title} href={card.href} className="workflow-card">
                <span className="workflow-title">{card.title}</span>
                <span className="workflow-count">
                  {card.count}
                  {card.amount && <span className="workflow-amount">{card.amount}</span>}
                </span>
                <span className="workflow-label">{card.label}</span>
                {card.details.map((detail) => (
                  <span key={detail} className="meta">
                    {detail}
                  </span>
                ))}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="today-heading">
        <div className="home-heading-row">
          <h2 id="today-heading" className="home-heading">
            {isFieldTech ? "Your visits today" : "Today's visits"}
          </h2>
          <Link href={isFieldTech ? "/visits" : "/schedule"} className="btn btn-secondary">
            {isFieldTech ? "My Visits" : "View Schedule"}
          </Link>
        </div>
        {visits.length === 0 ? (
          <p className="empty">No visits scheduled today.</p>
        ) : (
          <table className="table-clickable">
            <thead>
              <tr>
                <th>Time</th>
                <th>Job</th>
                <th>Customer</th>
                <th>Property</th>
                {!isFieldTech && <th>Technician</th>}
              </tr>
            </thead>
            <tbody>
              {visits.map((visit) => (
                <tr key={visit.id}>
                  <td>
                    {formatTime(visit.startTime)} – {formatTime(visit.endTime)}
                  </td>
                  <td className="cell-text">
                    <Link href={`/jobs/${visit.job.id}`} className="row-link">
                      {visit.job.title}
                    </Link>
                  </td>
                  <td>{visit.job.customer.name}</td>
                  <td>{visit.job.property.label ?? visit.job.property.address ?? "—"}</td>
                  {!isFieldTech && <td>{visit.user.fullName}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
