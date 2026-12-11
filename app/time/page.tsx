import Link from "next/link";
import { LiveTimer } from "@/components/LiveTimer";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import { approveTimeEntry, rejectTimeEntry } from "./actions";
import { businessDateString, formatShortDate, formatTime } from "@/lib/time";

// Time entries clocked offline that clashed with something (see
// lib/field-sync.ts) carry a reason for the office to check.
function ReviewFlag({ reason }: { reason: string | null }) {
  if (!reason) return null;
  return (
    <div className="review-flag">
      <span className="badge badge-danger">Needs review</span>
      <span className="meta">{reason}</span>
    </div>
  );
}

// Jobber-style: the day once, then just the times. An end time on a later
// day (overnight shift) also shows its date.
function formatEnd(clockIn: Date, clockOut: Date): string {
  if (businessDateString(clockIn) === businessDateString(clockOut)) return formatTime(clockOut);
  return `${formatShortDate(clockOut)}, ${formatTime(clockOut)}`;
}

function formatMinutes(clockIn: Date, clockOut: Date | null, breakMinutes: number | null) {
  if (!clockOut) return "—";
  const rawMinutes = Math.round((clockOut.getTime() - clockIn.getTime()) / 60000) - (breakMinutes ?? 0);
  const totalMinutes = Math.max(0, rawMinutes);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

export default async function TimePage() {
  const session = await requireSession();

  const canApprove = await hasPermission(session.userId, "approve_timesheets");

  const [myEntries, pendingEntries] = await Promise.all([
    prisma.timeEntry.findMany({
      where: { userId: session.userId },
      orderBy: { clockIn: "desc" },
      take: 25,
      include: { job: true },
    }),
    canApprove
      ? prisma.timeEntry.findMany({
          where: { approvalStatus: "pending", clockOut: { not: null } },
          orderBy: { clockOut: "asc" },
          include: { job: true, user: true },
        })
      : Promise.resolve([]),
  ]);

  return (
    <main>
      <div className="page-header">
        <h1>Time</h1>
      </div>

      <div className="card">
        <p className="section-title">My Time Entries</p>
        {myEntries.length === 0 ? (
          <p className="empty">No time entries yet. Clock in from a job's detail page.</p>
        ) : (
          <div className="table-scroll">
            <table className="table-compact">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Date</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Duration</th>
                  <th>Billable</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {myEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="cell-text">
                      <Link href={`/jobs/${entry.jobId}`}>{entry.job.title}</Link>
                    </td>
                    <td className="nowrap">{formatShortDate(entry.clockIn)}</td>
                    <td className="nowrap">{formatTime(entry.clockIn)}</td>
                    <td className="nowrap">{entry.clockOut ? formatEnd(entry.clockIn, entry.clockOut) : "In progress"}</td>
                    <td className="nowrap">
                      {entry.clockOut ? (
                        formatMinutes(entry.clockIn, entry.clockOut, entry.breakMinutes)
                      ) : (
                        <LiveTimer since={entry.clockIn} />
                      )}
                    </td>
                    <td>{entry.billable ? "Yes" : "No"}</td>
                    <td>
                      <span className={statusBadgeClass(entry.approvalStatus)}>
                        {formatEnum(entry.approvalStatus)}
                      </span>
                      <ReviewFlag reason={entry.reviewReason} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {canApprove && (
      <div className="card">
        <p className="section-title">Pending Approvals</p>
        {pendingEntries.length === 0 ? (
          <p className="empty">Nothing waiting on approval.</p>
        ) : (
          <div className="table-scroll">
            <table className="table-compact">
              <thead>
                <tr>
                  <th>Technician</th>
                  <th>Job</th>
                  <th>Date</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Duration</th>
                  <th>Billable</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pendingEntries.map((entry) => {
                  const approveThisEntry = approveTimeEntry.bind(null, entry.id);
                  const rejectThisEntry = rejectTimeEntry.bind(null, entry.id);
                  return (
                    <tr key={entry.id}>
                      <td className="cell-text">
                        {entry.user.fullName}
                        <ReviewFlag reason={entry.reviewReason} />
                      </td>
                      <td className="cell-text">
                        <Link href={`/jobs/${entry.jobId}`}>{entry.job.title}</Link>
                      </td>
                      <td className="nowrap">{formatShortDate(entry.clockIn)}</td>
                      <td className="nowrap">{formatTime(entry.clockIn)}</td>
                      <td className="nowrap">{entry.clockOut ? formatEnd(entry.clockIn, entry.clockOut) : "—"}</td>
                      <td className="nowrap">{formatMinutes(entry.clockIn, entry.clockOut, entry.breakMinutes)}</td>
                      <td>{entry.billable ? "Yes" : "No"}</td>
                      <td>
                        <div className="checkbox-list">
                          <form action={approveThisEntry}>
                            <button type="submit" className="btn btn-secondary">
                              Approve
                            </button>
                          </form>
                          <form action={rejectThisEntry}>
                            <button type="submit" className="btn-danger">
                              Reject
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}
    </main>
  );
}
