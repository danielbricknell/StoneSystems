import Link from "next/link";
import { LiveTimer } from "@/components/LiveTimer";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import { isAdminRole } from "@/lib/roles";
import { TimesheetsHeader } from "./TimesheetsHeader";
import { ReviewFlag } from "./ReviewFlag";
import { businessDateString, formatShortDate, formatTime } from "@/lib/time";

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

  const myEntries = await prisma.timeEntry.findMany({
    where: { userId: session.userId },
    orderBy: { clockIn: "desc" },
    take: 25,
    include: { job: true },
  });

  return (
    <main>
      <TimesheetsHeader active="mine" canApprove={canApprove} isAdmin={isAdminRole(session.roleName)} />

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
    </main>
  );
}
