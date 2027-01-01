import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import {
  addCalendarDays,
  businessDateString,
  formatCalendarDate,
  formatDateTime,
  formatInZone,
  formatTime,
  startOfBusinessDay,
} from "@/lib/time";
import { money } from "@/lib/money";
import { invoiceBalance, invoiceDisplayStatus } from "@/lib/invoices";
import { totalsFor } from "@/lib/totals";
import { requestTitle } from "@/lib/time-work";
import { waitingForApproval } from "@/lib/time-approval";
import { clockInGeneral } from "@/app/time/actions";
import { assessmentStatus, jobListStatus, requestListStatus, visitIsOpen, type RequestListStatus } from "@/lib/work-status";
import { WITH_TEAM, hasDate, teamNames, visitHours } from "@/lib/visits";
import { OPEN_REMINDERS } from "@/lib/recurring-billing";
import { getAccess } from "@/lib/permissions";
import { MENUS, type Menu, allows, inMenu, isOn } from "@/lib/permission-rules";

// Home, laid out like Jobber's: a greeting, the Workflow cards (requests,
// quotes, jobs, invoices that need attention) and today's visits.

function greeting(now: Date): string {
  const hour = Number(formatInZone(now, { hour: "numeric", hourCycle: "h23" }));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

// In the order Jobber groups today's appointments.
const VISIT_GROUPS = [
  { key: "overdue", label: "Overdue", badge: "badge badge-danger" },
  { key: "active", label: "Active", badge: "badge badge-success" },
  { key: "remaining", label: "Remaining", badge: "badge badge-info" },
  { key: "completed", label: "Completed", badge: "badge" },
] as const;

type WorkflowLine = { label: string; count: number; href: string; amount?: string };
// The first line is the one that needs attention most; it's shown large.
type WorkflowCard = { title: string; lines: WorkflowLine[] };

export default async function HomePage() {
  const session = await requireSession();
  const access = await getAccess(session.userId);
  const seesEveryone = allows(access, "schedule", "edit_all");
  const canSeeMoney = isOn(access, "pricing");
  const canApproveTime = allows(access, "time", "all");
  // Everyone's visits are on Schedule; their own on My Visits, if they may open it.
  const visitsPage = !seesEveryone && isOn(access, "visits") ? { href: "/visits", label: "My Visits" } : { href: "/schedule", label: "View Schedule" };

  const now = new Date();
  const today = businessDateString(now);
  const dayStart = startOfBusinessDay(today);
  const dayEnd = startOfBusinessDay(addCalendarDays(today, 1));

  const isToday = {
    startTime: { lt: dayEnd },
    endTime: { gt: dayStart },
    ...(!seesEveryone ? { team: { some: { userId: session.userId } } } : {}),
  };
  const [found, assessments, oldTimers, myTimers, waiting] = await Promise.all([
    prisma.appointment.findMany({
      where: isToday,
      orderBy: { startTime: "asc" },
      include: { ...WITH_TEAM, job: { include: { customer: true, property: true } } },
    }),
    prisma.assessment.findMany({
      where: isToday,
      include: { ...WITH_TEAM, request: { include: { matchedCustomer: true, property: true } } },
    }),
    // Timers nobody stopped: still running from an earlier day.
    prisma.timeEntry.findMany({
      where: {
        clockOut: null,
        clockIn: { lt: dayStart },
        ...(canApproveTime ? {} : { userId: session.userId }),
      },
      orderBy: { clockIn: "asc" },
      include: { user: true },
    }),
    prisma.timeEntry.count({ where: { userId: session.userId, clockOut: null } }),
    canApproveTime ? waitingForApproval() : null,
  ]);

  // A request's assessment counts among today's visits, as in Jobber.
  const visits = [
    ...found.map((visit) => ({
      ...visit,
      requestId: null,
      href: `/jobs/${visit.jobId}`,
      title: visit.job.title,
      customer: visit.job.customer.name,
      place: visit.job.property.label ?? visit.job.property.address,
    })),
    ...assessments.map((assessment) => ({
      ...assessment,
      jobId: null,
      status: assessmentStatus(assessment),
      href: `/service-requests/${assessment.requestId}`,
      title: `Assessment: ${requestTitle(assessment.request)}`,
      customer: assessment.request.matchedCustomer?.name ?? assessment.request.customerName ?? "No name",
      place: assessment.request.property?.label ?? assessment.request.propertyAddress,
    })),
  ]
    .filter(hasDate)
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

  const timers = await prisma.timeEntry.findMany({
    where: {
      clockOut: null,
      OR: [{ jobId: { in: visits.flatMap((v) => v.jobId ?? []) } }, { requestId: { in: visits.flatMap((v) => v.requestId ?? []) } }],
    },
    select: { userId: true, jobId: true, requestId: true },
  });
  const visitState = (visit: (typeof visits)[number]) => {
    if (!visitIsOpen(visit)) return "completed";
    const timed = timers.some(
      (t) => t.jobId === visit.jobId && t.requestId === visit.requestId && visit.team.some((m) => m.userId === t.userId),
    );
    if (timed) return "active";
    return visit.endTime < now ? "overdue" : "remaining";
  };
  const groups = VISIT_GROUPS.map((group) => ({
    ...group,
    visits: visits.filter((visit) => visitState(visit) === group.key),
  }));

  let cards: WorkflowCard[] = [];
  if (MENUS.some((menu) => inMenu(access, menu))) {
    const [requests, quotes, jobs, invoices] = await Promise.all([
      prisma.serviceRequest.findMany({ where: { status: "new" }, select: { status: true, assessment: true } }),
      prisma.quote.groupBy({ by: ["status"], _count: true, _sum: { total: true } }),
      prisma.job.findMany({
        where: { status: { notIn: ["invoiced", "closed"] } },
        select: {
          type: true,
          status: true,
          scheduledStart: true,
          scheduledEnd: true,
          appointments: { select: { startTime: true, endTime: true, status: true } },
          invoiceReminders: OPEN_REMINDERS,
          discountType: true,
          discountValue: true,
          taxName: true,
          taxRate: true,
          taxParts: true,
          taxAmount: true,
          lineItems: { select: { lineTotal: true, taxable: true } },
        },
      }),
      prisma.invoice.findMany({
        where: { status: { in: ["draft", "sent", "overdue"] } },
        select: { status: true, total: true, dueDate: true, payments: { select: { amount: true } } },
      }),
    ]);
    const jobRows = jobs.map((job) => ({
      status: jobListStatus(job, now),
      total: totalsFor(job.lineItems, job).total,
    }));
    const jobLine = (label: string, filter: string): WorkflowLine => {
      const matching = jobRows.filter((job) => filter === "active" || job.status === filter);
      return {
        label,
        count: matching.length,
        href: `/jobs?status=${filter}`,
        amount: canSeeMoney ? money(matching.reduce((sum, job) => sum + job.total, 0)) : undefined,
      };
    };
    const quoteLine = (label: string, status: string): WorkflowLine => {
      const row = quotes.find((r) => r.status === status);
      return {
        label,
        count: row?._count ?? 0,
        href: `/quotes?status=${status}`,
        amount: canSeeMoney ? money(row?._sum.total) : undefined,
      };
    };
    // What's still owed on them, not what they came to.
    const invoiceLine = (label: string, status: string): WorkflowLine => {
      const matching = invoices.filter((invoice) => invoiceDisplayStatus(invoice, today) === status);
      return {
        label,
        count: matching.length,
        href: `/invoices?status=${status}`,
        amount: money(matching.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0)),
      };
    };
    const requestLine = (label: string, status: RequestListStatus): WorkflowLine => ({
      label,
      count: requests.filter((r) => requestListStatus(r, now) === status).length,
      href: `/service-requests?status=${status}`,
    });

    const all: (WorkflowCard & { menu: Menu })[] = [
      {
        menu: "requests",
        title: "Requests",
        lines: [
          requestLine("New", "new"),
          requestLine("Assessment complete", "assessment_completed"),
          requestLine("Overdue", "overdue"),
        ],
      },
      {
        menu: "quotes",
        title: "Quotes",
        lines: [
          quoteLine("Approved", "accepted"),
          quoteLine("Draft", "draft"),
          quoteLine("Changes requested", "changes_requested"),
        ],
      },
      {
        menu: "jobs",
        title: "Jobs",
        lines: [
          jobLine("Requires invoicing", "requires_invoicing"),
          jobLine("Active", "active"),
          jobLine("Action required", "action_required"),
        ],
      },
      {
        menu: "invoices",
        title: "Invoices",
        lines: [
          invoiceLine("Awaiting payment", "sent"),
          invoiceLine("Draft", "draft"),
          invoiceLine("Past due", "overdue"),
        ],
      },
    ];
    cards = all.filter(({ menu }) => inMenu(access, menu));
  }

  const firstName = session.fullName.split(" ")[0] || session.fullName;

  return (
    <main>
      <p className="meta">{formatCalendarDate(today, { weekday: "long", month: "long", day: "numeric" })}</p>
      <div className="page-header">
        <h1>
          {greeting(now)}, {firstName}
        </h1>
        {/* While I'm on the clock, the bar at the top has Clock Out. */}
        {myTimers === 0 && allows(access, "time", "own_timers") && (
          <form action={clockInGeneral}>
            <button type="submit" className="btn">
              Clock In
            </button>
          </form>
        )}
      </div>

      {oldTimers.map((timer) => (
        <p key={timer.id} className="notice notice-warning">
          {timer.userId === session.userId ? "You've" : `${timer.user.fullName} has`} been clocked in since{" "}
          {formatDateTime(timer.clockIn)}. {allows(access, "time", "own") && <Link href={`/time/${timer.id}`}>Fix the time entry</Link>}
        </p>
      ))}

      {waiting && waiting.people > 0 && (
        <div className="notice notice-info notice-row">
          <span>
            <strong>
              {waiting.people} {waiting.people === 1 ? "person has" : "people have"} time to approve
            </strong>{" "}
            from before today.
          </span>
          <Link href="/time/by-person" className="btn btn-small">
            Review time
          </Link>
        </div>
      )}

      {cards.length > 0 && (
        <section aria-labelledby="workflow-heading">
          <h2 id="workflow-heading" className="home-heading">
            Workflow
          </h2>
          <div className="workflow-grid">
            {cards.map((card) => {
              const [main, ...rest] = card.lines;
              return (
                <div key={card.title} className="workflow-card">
                  <span className="workflow-title">{card.title}</span>
                  <Link href={main.href} className="workflow-main">
                    <span className="workflow-count">
                      {main.count}
                      {main.amount && <span className="workflow-amount">{main.amount}</span>}
                    </span>
                    <span className="workflow-label">{main.label}</span>
                  </Link>
                  {rest.map((item) => (
                    <Link key={item.label} href={item.href} className="overview-link">
                      <span>
                        {item.label} ({item.count})
                      </span>
                      {item.amount && <span className="meta">{item.amount}</span>}
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {allows(access, "schedule", "view_own") && <section aria-labelledby="today-heading">
        <div className="home-heading-row">
          <h2 id="today-heading" className="home-heading">
            {seesEveryone ? "Today's visits" : "Your visits today"}
          </h2>
          <Link href={visitsPage.href} className="btn btn-secondary">
            {visitsPage.label}
          </Link>
        </div>
        {visits.length === 0 ? (
          <p className="empty">No visits scheduled today.</p>
        ) : (
          <>
            <p className="visit-totals">
              <span>
                <strong>{visits.length}</strong> Total
              </span>
              {groups.map((group) => (
                <span key={group.key}>
                  <strong>{group.visits.length}</strong> {group.label}
                </span>
              ))}
            </p>
            <div className="table-scroll">
              <table className="table-clickable">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Customer</th>
                    <th>Work</th>
                    <th>Property</th>
                    {seesEveryone && <th>Assigned</th>}
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.flatMap((group) =>
                    group.visits.map((visit) => (
                      <tr key={visit.id}>
                        <td className="nowrap">
                          {visitHours(visit)}
                        </td>
                        <td className="cell-text">
                          <Link href={visit.href} className="row-link">
                            {visit.customer}
                          </Link>
                        </td>
                        <td className="cell-text">{visit.title}</td>
                        <td className="cell-text">{visit.place ?? "—"}</td>
                        {seesEveryone && <td className="cell-text">{teamNames(visit.team)}</td>}
                        <td>
                          <span className={group.badge}>{group.label}</span>
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>}
    </main>
  );
}
