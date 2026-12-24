import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { isAdminRole } from "@/lib/roles";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { formatHoursMinutes, workedMinutes } from "@/lib/hours";
import { listHref, param, type SearchParams } from "@/lib/list-params";
import { businessDateString, formatCalendarDate } from "@/lib/time";
import { approvePersonTime } from "../actions";
import { EntriesTable, entryDetails } from "../EntriesTable";
import { TimesheetsHeader } from "../TimesheetsHeader";
import { clockedInDuring, quickRanges, readRange } from "./range";

const PATH = "/time/by-person";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

function entryCount(n: number) {
  return `${n} ${n === 1 ? "entry" : "entries"}`;
}

// Timesheets → By person: pick someone and any dates, check their time, and
// approve or export it. With nobody picked, the team and what's left to approve.
// (Jobber approves a whole pay period at once; Stone Systems prefers per person.)
export default async function TimeByPersonPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requirePermissionOrRedirect("approve_timesheets", "/time");
  // Taken before reading the entries: approving only covers time seen here.
  const loadedAt = new Date().toISOString();

  const ranges = await quickRanges();
  const range = readRange(param(searchParams, "from"), param(searchParams, "to"), ranges[0]);
  const { from, to } = range;

  const [team, entries] = await Promise.all([
    prisma.user.findMany({
      where: { email: { not: SYSTEM_USER_EMAIL } },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, active: true },
    }),
    prisma.timeEntry.findMany({
      where: { clockIn: clockedInDuring(range) },
      orderBy: { clockIn: "asc" },
      include: entryDetails,
    }),
  ]);

  const person = team.find((p) => p.id === param(searchParams, "person"));
  // Everyone active, plus former team members with time in these days.
  const rows = team
    .filter((p) => p.active || p.id === person?.id || entries.some((e) => e.userId === p.id))
    .map((p) => {
      const theirs = entries.filter((e) => e.userId === p.id);
      return {
        ...p,
        entries: theirs,
        minutes: theirs.reduce((sum, e) => sum + workedMinutes(e), 0),
        breaks: theirs.reduce((sum, e) => sum + (e.clockOut ? (e.breakMinutes ?? 0) : 0), 0),
        pending: theirs.filter((e) => e.clockOut && e.approvalStatus === "pending").length,
        clockedIn: theirs.some((e) => !e.clockOut),
        needsReview: theirs.some((e) => e.reviewReason),
      };
    });
  const selected = person && rows.find((r) => r.id === person.id);

  const days = Array.from(new Set(selected?.entries.map((e) => businessDateString(e.clockIn)))).map((day) => ({
    label: formatCalendarDate(day, { weekday: "long", month: "long", day: "numeric", year: "numeric" }),
    entries: selected!.entries.filter((e) => businessDateString(e.clockIn) === day),
  }));

  // Links leave out a past "approved" message.
  const href = (changes: Record<string, string | null>) =>
    listHref(PATH, searchParams, { from, to, approved: null, left: null, ...changes });
  const approved = Number(param(searchParams, "approved"));
  const left = Number(param(searchParams, "left"));
  const today = businessDateString();

  return (
    <main>
      <TimesheetsHeader active="by-person" canApprove isAdmin={isAdminRole(session.roleName)} />

      {approved > 0 && (
        <p className="notice notice-success" role="status">
          Approved {entryCount(approved)}.
        </p>
      )}
      {left > 0 && selected && selected.pending > 0 && (
        <p className="notice notice-warning" role="status">
          Some time was added or changed after you opened the page, so it wasn&apos;t approved. Check it below, then
          approve again.
        </p>
      )}

      {/* Keyed so the boxes follow the address (Back button, links). */}
      <form key={`${person?.id}:${from}:${to}`} action={PATH} className="card form-inline person-range">
        <div className="field">
          <label htmlFor="person">Team member</label>
          <select id="person" name="person" defaultValue={person?.id ?? ""}>
            <option value="">Everyone</option>
            {rows.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="from">From</label>
          <input id="from" name="from" type="date" required defaultValue={from} />
        </div>
        <div className="field">
          <label htmlFor="to">To</label>
          <input id="to" name="to" type="date" required defaultValue={to} />
        </div>
        <button type="submit" className="btn">
          Show
        </button>
        <nav className="segmented" aria-label="Quick dates">
          {ranges.map((r) => {
            const active = r.from === from && r.to === to;
            return (
              <Link
                key={r.label}
                href={href({ from: r.from, to: r.to })}
                className={active ? "active" : "segment"}
                aria-current={active ? "page" : undefined}
              >
                {r.label}
              </Link>
            );
          })}
        </nav>
      </form>

      {selected ? (
        <>
          <div className="schedule-toolbar">
            <h2 className="period-title">{selected.fullName}</h2>
            <div className="schedule-dates">
              <Link href={`/time/new?date=${to < today ? to : today}&person=${selected.id}`} className="btn btn-secondary">
                New Entry
              </Link>
              {selected.entries.length > 0 && (
                <a href={`${PATH}/export?person=${selected.id}&from=${from}&to=${to}`} className="btn btn-secondary">
                  Export (CSV)
                </a>
              )}
              {selected.pending > 0 && (
                <form action={approvePersonTime.bind(null, selected.id, from, to, loadedAt)}>
                  <button type="submit" className="btn">
                    Approve {entryCount(selected.pending)}
                  </button>
                </form>
              )}
            </div>
          </div>

          <div className="tiles">
            <div className="tile">
              <span className="tile-label">Hours</span>
              <strong>{formatHoursMinutes(selected.minutes)}</strong>
            </div>
            <div className="tile">
              <span className="tile-label">Breaks (unpaid)</span>
              <strong>{formatHoursMinutes(selected.breaks)}</strong>
            </div>
            <div className="tile">
              <span className="tile-label">Days with time</span>
              <strong>{days.length}</strong>
            </div>
          </div>

          {selected.clockedIn && (
            <p className="meta">Still clocked in. That entry can be approved once they clock out.</p>
          )}
          {days.length === 0 ? (
            <p className="empty">No time in these dates.</p>
          ) : (
            <EntriesTable days={days} canApprove />
          )}
        </>
      ) : (
        <>
          <div className="schedule-toolbar">
            <h2 className="period-title">Everyone</h2>
            {entries.length > 0 && (
              <a href={`${PATH}/export?from=${from}&to=${to}`} className="btn btn-secondary">
                Export Everyone (CSV)
              </a>
            )}
          </div>
          <div className="card">
            <table className="table-compact table-clickable people-table">
              <thead>
                <tr>
                  <th>Team member</th>
                  <th className="num">Hours</th>
                  <th className="num">Breaks</th>
                  <th className="num">To approve</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="cell-text">
                      <span className="person">
                        <span className="avatar" aria-hidden="true">
                          {initials(row.fullName)}
                        </span>
                        <span>
                          <Link href={href({ person: row.id })} className="row-link">
                            {row.fullName}
                          </Link>
                          {row.clockedIn && <span className="badge badge-info person-badge">Clocked in</span>}
                          {row.needsReview && <span className="badge badge-danger person-badge">Needs review</span>}
                        </span>
                      </span>
                    </td>
                    <td className="num" data-label="Hours">
                      {formatHoursMinutes(row.minutes)}
                    </td>
                    <td className="num" data-label="Breaks">
                      {formatHoursMinutes(row.breaks)}
                    </td>
                    <td className="num" data-label="To approve">
                      {row.pending > 0 ? entryCount(row.pending) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
