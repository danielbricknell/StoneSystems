import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { isAdminRole } from "@/lib/roles";
import { getSetting } from "@/lib/settings";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import {
  businessDateString,
  formatCalendarDate,
  formatDateTime,
  formatTime,
  isDateString,
} from "@/lib/time";
import {
  PAY_PERIOD_STATUS_BADGES,
  PAY_PERIOD_STATUS_LABELS,
  formatDecimalHours,
  formatHoursMinutes,
  formatPayPeriod,
  payPeriodCanBeApproved,
  payPeriodContaining,
  payPeriodDays,
  payPeriodInstants,
  payPeriodStatus,
  recentPayPeriods,
  workedMinutes,
  type PayPeriodRange,
} from "@/lib/pay-periods";
import { workTitle } from "@/lib/time-work";
import { approvePayPeriod } from "../actions";
import { TimesheetsHeader } from "../TimesheetsHeader";
import { ReviewFlag } from "../ReviewFlag";

// Timesheets → Pay period, after Jobber's: pick a period, see each team
// member's hours and breaks, open someone's hours by day and by entry, and
// approve the whole period at once.

const PERIODS_LISTED = 6;

const ERRORS: Record<string, string> = {
  "not-ended":
    "This pay period hasn't ended yet. Until then, your team can keep adding their time.",
  "clocked-in":
    "Someone is still clocked in during this pay period. They need to clock out before it can be approved.",
  changed: "The pay period settings have changed. Pick the pay period again.",
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export default async function PayPeriodPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const session = await requirePermissionOrRedirect(
    "approve_timesheets",
    "/time",
  );
  const settings = await getSetting("timesheets.payPeriod");

  const listed = recentPayPeriods(settings, PERIODS_LISTED);
  const period: PayPeriodRange = isDateString(searchParams.period)
    ? payPeriodContaining(searchParams.period, settings)
    : listed[0];
  if (!listed.some((p) => p.start === period.start)) {
    listed.push(period);
    listed.sort((a, b) => (a.start < b.start ? 1 : -1));
  }

  const oldest = payPeriodInstants(listed[listed.length - 1]).from;
  const newest = payPeriodInstants(listed[0]).to;
  const { from, to } = payPeriodInstants(period);

  const [approvals, pendingTimes, entries, activeUsers] = await Promise.all([
    prisma.payPeriod.findMany({
      where: { startDate: { in: listed.map((p) => p.start) } },
      include: { approver: { select: { fullName: true } } },
    }),
    prisma.timeEntry.findMany({
      where: {
        approvalStatus: "pending",
        clockIn: { gte: oldest, lt: newest },
      },
      select: { clockIn: true },
    }),
    prisma.timeEntry.findMany({
      where: { clockIn: { gte: from, lt: to } },
      orderBy: { clockIn: "asc" },
      include: { job: { select: { id: true, title: true } } },
    }),
    prisma.user.findMany({
      where: { active: true, email: { not: SYSTEM_USER_EMAIL } },
      select: { id: true, fullName: true },
    }),
  ]);

  const approvalFor = (p: PayPeriodRange) =>
    approvals.find((a) => a.startDate === p.start && a.endDate === p.end) ??
    null;
  const pendingIn = (p: PayPeriodRange) =>
    pendingTimes.filter((t) => {
      const day = businessDateString(t.clockIn);
      return day >= p.start && day <= p.end;
    }).length;
  const statusOf = (p: PayPeriodRange) =>
    payPeriodStatus(p, approvalFor(p) !== null, pendingIn(p));

  const status = statusOf(period);
  const approval = approvalFor(period);

  // Everyone active, plus anyone no longer active who has time in the period.
  const people = new Map(activeUsers.map((u) => [u.id, u.fullName]));
  const missing = entries.map((e) => e.userId).filter((id) => !people.has(id));
  if (missing.length > 0) {
    const former = await prisma.user.findMany({
      where: { id: { in: Array.from(new Set(missing)) } },
      select: { id: true, fullName: true },
    });
    for (const u of former) people.set(u.id, u.fullName);
  }
  const rows = Array.from(people, ([id, name]) => {
    const theirs = entries.filter((e) => e.userId === id);
    return {
      id,
      name,
      minutes: theirs.reduce((sum, e) => sum + workedMinutes(e), 0),
      breaks: theirs.reduce(
        (sum, e) => sum + (e.clockOut ? (e.breakMinutes ?? 0) : 0),
        0,
      ),
      clockedIn: theirs.some((e) => !e.clockOut),
      needsReview: theirs.some((e) => e.reviewReason),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const href = (params: { period?: string; member?: string; day?: string }) => {
    const query = new URLSearchParams();
    query.set("period", params.period ?? period.start);
    if (params.member) query.set("member", params.member);
    if (params.day) query.set("day", params.day);
    return `/time/pay-period?${query}`;
  };

  // The hours drawer: one person's days, or one day's entries.
  const member = searchParams.member
    ? rows.find((r) => r.id === searchParams.member)
    : undefined;
  const day =
    member &&
    isDateString(searchParams.day) &&
    searchParams.day >= period.start &&
    searchParams.day <= period.end
      ? searchParams.day
      : undefined;
  const memberEntries = member
    ? entries.filter((e) => e.userId === member.id)
    : [];
  const dayEntries = day
    ? memberEntries.filter((e) => businessDateString(e.clockIn) === day)
    : [];

  const approveThisPeriod = approvePayPeriod.bind(null, period.start);
  const canApproveNow = payPeriodCanBeApproved(period);

  return (
    <main>
      <TimesheetsHeader
        active="pay-period"
        canApprove
        isAdmin={isAdminRole(session.roleName)}
      />

      {searchParams.approved && (
        <p className="notice notice-success" role="status">
          Pay period approved.
        </p>
      )}
      {searchParams.error && ERRORS[searchParams.error] && (
        <p className="notice notice-danger" role="status">
          {ERRORS[searchParams.error]}
        </p>
      )}

      <div className="pay-period-head">
        {/* Keyed so it starts closed again after picking a period. */}
        <details key={period.start} className="period-picker">
          <summary>
            <span className="period-title">{formatPayPeriod(period)}</span>
            <span className="period-chevron" aria-hidden="true">
              ⌄
            </span>
          </summary>
          <ul className="period-menu">
            {listed.map((p) => {
              const s = statusOf(p);
              return (
                <li key={p.start}>
                  <Link
                    href={href({ period: p.start })}
                    className={`period-option${p.start === period.start ? " active" : ""}`}
                  >
                    <span className="period-option-title">
                      {formatPayPeriod(p)}
                    </span>
                    <span className={PAY_PERIOD_STATUS_BADGES[s]}>
                      {PAY_PERIOD_STATUS_LABELS[s]}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </details>
        <span className={PAY_PERIOD_STATUS_BADGES[status]}>
          {PAY_PERIOD_STATUS_LABELS[status]}
        </span>
        {approval && status === "approved" && (
          <p className="meta">
            Approved by {approval.approver.fullName} on{" "}
            {formatDateTime(approval.approvedAt)}
          </p>
        )}
        {approval && status !== "approved" && (
          <p className="meta">
            Approved by {approval.approver.fullName} on{" "}
            {formatDateTime(approval.approvedAt)}, but time has been added
            since. Approve it again to include that time.
          </p>
        )}

        <div className="pay-period-actions">
          {status !== "approved" &&
            (canApproveNow ? (
              <form action={approveThisPeriod} className="pay-period-approve">
                <button type="submit" className="btn">
                  Approve pay period
                </button>
              </form>
            ) : (
              <div className="pay-period-approve">
                <button
                  type="button"
                  className="btn"
                  disabled
                  aria-describedby="approve-when"
                >
                  Approve pay period
                </button>
              </div>
            ))}
          <details key={period.start} className="more-menu">
            <summary
              className="more-menu-button"
              aria-label="Pay period actions"
              title="Pay period actions"
            >
              •••
            </summary>
            <div className="more-menu-list">
              <a
                href={`/time/pay-period/export?period=${period.start}`}
                className="row-menu-item"
              >
                Export (CSV)
              </a>
            </div>
          </details>
        </div>
        {status !== "approved" && !canApproveNow && (
          <p id="approve-when" className="meta">
            This pay period hasn&apos;t ended yet. You can approve it on{" "}
            {formatCalendarDate(period.end, { month: "long", day: "numeric" })}.
          </p>
        )}
      </div>

      <div className="card">
        <table className="table-compact pay-period-table">
          <thead>
            <tr>
              <th>Team member</th>
              <th className="num">Hours</th>
              <th className="num">Breaks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="cell-text">
                  <span className="person">
                    <span className="avatar" aria-hidden="true">
                      {initials(row.name)}
                    </span>
                    <span>
                      {row.name}
                      {row.clockedIn && (
                        <span className="badge badge-info person-badge">
                          Clocked in
                        </span>
                      )}
                      {row.needsReview && (
                        <span className="badge badge-danger person-badge">
                          Needs review
                        </span>
                      )}
                    </span>
                  </span>
                </td>
                <td className="num" data-label="Hours">
                  <Link
                    href={href({ member: row.id })}
                    className="hours-link"
                    aria-label={`View hours for ${row.name}`}
                  >
                    {formatHoursMinutes(row.minutes)}
                  </Link>
                </td>
                <td className="num" data-label="Breaks">
                  <span>
                    {row.breaks > 0
                      ? formatHoursMinutes(row.breaks).replace(/^0h /, "")
                      : "0m"}
                    <span className="meta block">Unpaid</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="meta">
          Showing {rows.length} team member{rows.length === 1 ? "" : "s"}
        </p>
      </div>

      {member && (
        <>
          <Link
            href={href({})}
            className="drawer-backdrop"
            aria-label="Close"
            scroll={false}
          />
          <aside className="drawer" aria-label={`Hours for ${member.name}`}>
            <div className="drawer-header">
              {day ? (
                <Link
                  href={href({ member: member.id })}
                  className="back-link"
                  aria-label="Back to days"
                  scroll={false}
                >
                  ←
                </Link>
              ) : (
                <h2>Hours</h2>
              )}
              <Link
                href={href({})}
                className="back-link"
                aria-label="Close"
                scroll={false}
              >
                ×
              </Link>
            </div>

            {day ? (
              <>
                <h2 className="drawer-title">
                  {formatCalendarDate(day, {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </h2>
                <p className="drawer-subtitle">{member.name}</p>
                {(() => {
                  const worked = dayEntries.reduce(
                    (sum, e) => sum + workedMinutes(e),
                    0,
                  );
                  const breaks = dayEntries.reduce(
                    (sum, e) => sum + (e.clockOut ? (e.breakMinutes ?? 0) : 0),
                    0,
                  );
                  return (
                    <div className="tiles">
                      <div className="tile">
                        <span className="tile-label">Hours</span>
                        <strong>{formatDecimalHours(worked)}</strong>
                      </div>
                      <div className="tile">
                        <span className="tile-label">Break</span>
                        <strong>{formatDecimalHours(breaks)}</strong>
                      </div>
                      <div className="tile">
                        <span className="tile-label">Total</span>
                        <strong>{formatDecimalHours(worked + breaks)}</strong>
                      </div>
                    </div>
                  );
                })()}
                {dayEntries.length === 0 ? (
                  <p className="empty">No time on this day.</p>
                ) : (
                  <ul className="drawer-list">
                    {dayEntries.map((e) => (
                      <li key={e.id} className="drawer-row">
                        <div>
                          {e.job ? <Link href={`/jobs/${e.job.id}`}>{e.job.title}</Link> : workTitle(e)}
                          <div className="meta">
                            {formatTime(e.clockIn)} –{" "}
                            {e.clockOut
                              ? formatTime(e.clockOut)
                              : "still clocked in"}
                            {e.clockOut &&
                              businessDateString(e.clockOut) !== day &&
                              " (next day)"}
                          </div>
                          <ReviewFlag reason={e.reviewReason} />
                          <Link href={`/time/${e.id}`} className="btn-text">
                            Edit
                          </Link>
                        </div>
                        <strong className="nowrap">
                          {formatDecimalHours(workedMinutes(e))}
                        </strong>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <>
                <h2 className="drawer-title">{member.name}</h2>
                <p className="drawer-subtitle">{formatPayPeriod(period)}</p>
                <div className="tiles">
                  <div className="tile">
                    <span className="tile-label">Hours</span>
                    <strong>{formatDecimalHours(member.minutes)}</strong>
                  </div>
                  <div className="tile">
                    <span className="tile-label">Breaks</span>
                    <strong>{formatDecimalHours(member.breaks)}</strong>
                  </div>
                </div>
                <ul className="drawer-list">
                  {payPeriodDays(period).map((d) => {
                    const worked = memberEntries
                      .filter((e) => businessDateString(e.clockIn) === d)
                      .reduce((sum, e) => sum + workedMinutes(e), 0);
                    return (
                      <li key={d}>
                        <Link
                          href={href({ member: member.id, day: d })}
                          className="drawer-row drawer-link"
                          scroll={false}
                        >
                          <span>
                            {formatCalendarDate(d, {
                              weekday: "long",
                              month: "long",
                              day: "numeric",
                            })}
                          </span>
                          <strong
                            className={worked === 0 ? "muted" : undefined}
                          >
                            {formatDecimalHours(worked)}
                          </strong>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </aside>
        </>
      )}
    </main>
  );
}
