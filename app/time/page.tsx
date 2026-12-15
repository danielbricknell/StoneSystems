import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { isAdminRole } from "@/lib/roles";
import { getSetting } from "@/lib/settings";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import { formatHoursMinutes, workedMinutes } from "@/lib/pay-periods";
import { listHref, param, type SearchParams } from "@/lib/list-params";
import { LiveTimer } from "@/components/LiveTimer";
import { ListFilters } from "@/components/ListFilters";
import {
  addCalendarDays,
  businessDateString,
  calendarDayOfMonth,
  formatCalendarDate,
  formatShortDate,
  formatTime,
  isDateString,
  startOfBusinessDay,
  startOfCalendarWeek,
} from "@/lib/time";
import { TimesheetsHeader } from "./TimesheetsHeader";
import { ReviewFlag } from "./ReviewFlag";
import { TIME_ENTRY_ERRORS } from "./entry-errors";
import { clockInFromTimesheets, clockOut } from "./actions";

const PATH = "/time";

// Jobber-style: the day once, then just the times. An end time on a later
// day (overnight shift) also shows its date.
function formatEnd(clockIn: Date, clockOutAt: Date): string {
  if (businessDateString(clockIn) === businessDateString(clockOutAt)) return formatTime(clockOutAt);
  return `${formatShortDate(clockOutAt)}, ${formatTime(clockOutAt)}`;
}

// Timesheets, after Jobber's: a Day or Week of time per team member with
// totals. People who approve time see everyone; others see their own.
export default async function TimesheetsPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireSession();
  const [canApprove, settings] = await Promise.all([
    hasPermission(session.userId, "approve_timesheets"),
    getSetting("schedule.view"),
  ]);

  const today = businessDateString();
  const view = param(searchParams, "view") === "day" ? "day" : "week";
  const requested = param(searchParams, "date");
  const date = isDateString(requested) ? requested : today;
  const first = view === "week" ? startOfCalendarWeek(date, settings.weekStartsOn) : date;
  const dayCount = view === "week" ? 7 : 1;
  const days = Array.from({ length: dayCount }, (_, i) => addCalendarDays(first, i));
  const personId = canApprove ? param(searchParams, "person") : "";

  const [team, jobs, entries, running] = await Promise.all([
    prisma.user.findMany({
      where: canApprove ? { email: { not: SYSTEM_USER_EMAIL } } : { id: session.userId },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, active: true },
    }),
    prisma.job.findMany({
      where: { status: { notIn: ["closed", "invoiced"] } },
      orderBy: [{ customer: { name: "asc" } }, { title: "asc" }],
      select: { id: true, title: true, customer: { select: { name: true } } },
    }),
    prisma.timeEntry.findMany({
      where: {
        clockIn: { gte: startOfBusinessDay(first), lt: startOfBusinessDay(addCalendarDays(first, dayCount)) },
        ...(canApprove ? {} : { userId: session.userId }),
      },
      orderBy: { clockIn: "asc" },
      include: { job: { include: { customer: true } } },
    }),
    prisma.timeEntry.findMany({
      where: { clockOut: null, ...(canApprove ? {} : { userId: session.userId }) },
      orderBy: { clockIn: "asc" },
      include: { job: true, user: true },
    }),
  ]);

  // Everyone active, plus former team members with time in these days.
  const people = team.filter(
    (p) => (!personId || p.id === personId) && (p.active || entries.some((e) => e.userId === p.id)),
  );
  const rows = people.map((person) => {
    const theirs = entries.filter((e) => e.userId === person.id);
    return {
      person,
      entries: theirs,
      byDay: days.map((day) => theirs.filter((e) => businessDateString(e.clockIn) === day)),
      total: theirs.reduce((sum, e) => sum + workedMinutes(e), 0),
    };
  });
  const grandTotal = rows.reduce((sum, row) => sum + row.total, 0);

  const activeTeam = team.filter((p) => p.active);
  const mine = running.find((e) => e.userId === session.userId);
  const errorCode = param(searchParams, "error");
  const title =
    view === "day"
      ? formatCalendarDate(first, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
      : `${formatCalendarDate(first, { month: "short", day: "numeric" })} – ${formatCalendarDate(days[6], { dateStyle: "medium" })}`;
  // Links leave out a past error message.
  const href = (changes: Record<string, string | null>) => listHref(PATH, searchParams, { error: null, ...changes });

  return (
    <main>
      <TimesheetsHeader active="timesheets" canApprove={canApprove} isAdmin={isAdminRole(session.roleName)} />

      {TIME_ENTRY_ERRORS[errorCode] && (
        <p className="notice notice-danger" role="alert">
          Not saved. {TIME_ENTRY_ERRORS[errorCode]}
        </p>
      )}

      <div className="card">
        {running.length > 0 && (
          <ul className="running-timers">
            {running.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{entry.userId === session.userId ? "You" : entry.user.fullName}</strong>{" "}
                  <LiveTimer since={entry.clockIn} />
                  <div className="meta">
                    <Link href={`/jobs/${entry.jobId}`}>{entry.job.title}</Link> since{" "}
                    {businessDateString(entry.clockIn) === today ? "" : `${formatShortDate(entry.clockIn)}, `}
                    {formatTime(entry.clockIn)}
                  </div>
                </div>
                <form action={clockOut.bind(null, entry.id)} className="clock-out-form">
                  <label>
                    <span className="meta">Break (min)</span>
                    <input name="breakMinutes" type="number" min="0" defaultValue="0" />
                  </label>
                  <input type="hidden" name="billable" value={entry.billable ? "on" : ""} />
                  <button type="submit" className="btn">
                    Clock Out
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {(canApprove || !mine) && (
          <form action={clockInFromTimesheets} className={running.length > 0 ? "form-inline" : "form-inline first"}>
            {canApprove && (
              <div className="field">
                <label htmlFor="userId">Team member</label>
                <select id="userId" name="userId" defaultValue={session.userId}>
                  {activeTeam.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="field">
              <label htmlFor="jobId">Job</label>
              <select id="jobId" name="jobId" required defaultValue="">
                <option value="">Select a job</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.customer.name} – {job.title}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn">
              Clock In
            </button>
          </form>
        )}
      </div>

      <div className="schedule-toolbar">
        <div className="schedule-dates">
          <Link href={href({ date: addCalendarDays(first, -dayCount) })} className="icon-btn" aria-label={`Previous ${view}`}>
            ‹
          </Link>
          <Link href={href({ date: addCalendarDays(first, dayCount) })} className="icon-btn" aria-label={`Next ${view}`}>
            ›
          </Link>
          <h2 className="period-title">{title}</h2>
          <Link href={href({ date: null })} className="btn btn-secondary">
            Today
          </Link>
        </div>
        <div className="schedule-dates">
          <nav className="segmented" aria-label="Timesheet view">
            {(["day", "week"] as const).map((v) => (
              <Link
                key={v}
                href={href({ view: v, date })}
                className={v === view ? "active" : "segment"}
                aria-current={v === view ? "page" : undefined}
              >
                {v === "day" ? "Day" : "Week"}
              </Link>
            ))}
          </nav>
          <Link href={`/time/new?date=${view === "day" ? first : today}${personId ? `&person=${personId}` : ""}`} className="btn">
            New Entry
          </Link>
        </div>
      </div>

      {canApprove && (
        <ListFilters
          action={PATH}
          keep={{ view, date }}
          filters={[
            {
              name: "person",
              label: "Team",
              value: personId,
              options: [{ value: "", label: "All" }, ...activeTeam.map((p) => ({ value: p.id, label: p.fullName }))],
            },
          ]}
        />
      )}

      {view === "week" ? (
        <div className="table-scroll">
          <table className="table-compact timesheet-week">
            <thead>
              <tr>
                <th>Team member</th>
                {days.map((day) => (
                  <th key={day} className={`num${day === today ? " is-today" : ""}`}>
                    {formatCalendarDate(day, { weekday: "short" })} {calendarDayOfMonth(day)}
                  </th>
                ))}
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.person.id}>
                  <td>{row.person.fullName}</td>
                  {row.byDay.map((list, i) => (
                    <td key={days[i]} className={`num${days[i] === today ? " is-today" : ""}`}>
                      <Link
                        href={href({ view: "day", date: days[i], person: canApprove ? row.person.id : null })}
                        className={list.length > 0 ? "hours-link" : "hours-link muted"}
                        aria-label={`${row.person.fullName}, ${formatCalendarDate(days[i], { weekday: "long", month: "long", day: "numeric" })}`}
                      >
                        {list.some((e) => !e.clockOut)
                          ? "Clocked in"
                          : formatHoursMinutes(list.reduce((sum, e) => sum + workedMinutes(e), 0))}
                      </Link>
                    </td>
                  ))}
                  <td className="num">
                    <strong>{formatHoursMinutes(row.total)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
            {rows.length > 1 && (
              <tfoot>
                <tr>
                  <td>
                    <strong>Total</strong>
                  </td>
                  {days.map((day, i) => (
                    <td key={day} className="num">
                      {formatHoursMinutes(
                        rows.reduce((sum, row) => sum + row.byDay[i].reduce((s, e) => s + workedMinutes(e), 0), 0),
                      )}
                    </td>
                  ))}
                  <td className="num">
                    <strong>{formatHoursMinutes(grandTotal)}</strong>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : (
        rows.map((row) => (
          <details key={`${row.person.id}:${first}`} className="card person-day" open={row.entries.length > 0 || rows.length === 1}>
            <summary>
              <strong>{row.person.fullName}</strong>
              <span>{formatHoursMinutes(row.total)}</span>
            </summary>
            {row.entries.length === 0 ? (
              <p className="empty">No time on this day.</p>
            ) : (
              <div className="table-scroll">
                <table className="table-compact">
                  <thead>
                    <tr>
                      <th>Job</th>
                      <th>Start</th>
                      <th>End</th>
                      <th>Break</th>
                      <th>Duration</th>
                      <th>Status</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {row.entries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="cell-text">
                          <Link href={`/jobs/${entry.jobId}`}>{entry.job.title}</Link>
                          <div className="row-sub">{entry.notes ?? entry.job.customer.name}</div>
                        </td>
                        <td className="nowrap">{formatTime(entry.clockIn)}</td>
                        <td className="nowrap">{entry.clockOut ? formatEnd(entry.clockIn, entry.clockOut) : "In progress"}</td>
                        <td className="nowrap">{entry.breakMinutes ? formatHoursMinutes(entry.breakMinutes) : "—"}</td>
                        <td className="nowrap">
                          {entry.clockOut ? formatHoursMinutes(workedMinutes(entry)) : <LiveTimer since={entry.clockIn} />}
                        </td>
                        <td>
                          <span className={statusBadgeClass(entry.approvalStatus)}>{formatEnum(entry.approvalStatus)}</span>
                          {!entry.billable && <span className="badge">Not billable</span>}
                          <ReviewFlag reason={entry.reviewReason} />
                        </td>
                        <td className="row-actions">
                          {(canApprove || entry.approvalStatus !== "approved") && (
                            <Link href={`/time/${entry.id}`} className="btn-text">
                              Edit
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </details>
        ))
      )}
    </main>
  );
}
