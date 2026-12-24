import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { LiveTimer } from "@/components/LiveTimer";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import { formatHoursMinutes, workedMinutes } from "@/lib/hours";
import { businessDateString, formatShortDate, formatTime } from "@/lib/time";
import { workTitle } from "@/lib/time-work";
import { ReviewFlag } from "./ReviewFlag";

/** What a time entry has to be loaded with to be listed here. */
export const entryDetails = {
  job: { include: { customer: true } },
  approver: { select: { fullName: true } },
} satisfies Prisma.TimeEntryInclude;

type Entry = Prisma.TimeEntryGetPayload<{ include: typeof entryDetails }>;

// Jobber-style: the day once, then just the times. A time on another day than
// the start (overnight shift) also shows its date.
function formatBeside(clockIn: Date, other: Date): string {
  if (businessDateString(clockIn) === businessDateString(other)) return formatTime(other);
  return `${formatShortDate(other)}, ${formatTime(other)}`;
}

// One person's time entries, under a heading per day when days have a label.
export function EntriesTable({
  days,
  canApprove,
}: {
  days: { label?: string; entries: Entry[] }[];
  canApprove: boolean;
}) {
  return (
    <div className="table-scroll">
      <table className="table-compact">
        <thead>
          <tr>
            <th>Job or category</th>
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
        {days.map((day, i) => (
          <tbody key={day.label ?? i}>
            {day.label && (
              <tr className="day-heading">
                <th colSpan={4} scope="rowgroup">
                  {day.label}
                </th>
                <th colSpan={3}>{formatHoursMinutes(day.entries.reduce((sum, e) => sum + workedMinutes(e), 0))}</th>
              </tr>
            )}
            {day.entries.map((entry) => (
              <tr key={entry.id}>
                <td className="cell-text">
                  {entry.jobId ? <Link href={`/jobs/${entry.jobId}`}>{workTitle(entry)}</Link> : workTitle(entry)}
                  <div className="row-sub">{entry.notes ?? entry.job?.customer.name}</div>
                </td>
                <td className="nowrap">
                  {formatTime(entry.clockIn)}
                  {entry.originalClockIn && (
                    <>
                      <span className="badge badge-warning person-badge">Edited</span>
                      <div className="row-sub">was {formatBeside(entry.clockIn, entry.originalClockIn)}</div>
                    </>
                  )}
                </td>
                <td className="nowrap">{entry.clockOut ? formatBeside(entry.clockIn, entry.clockOut) : "In progress"}</td>
                <td className="nowrap">{entry.breakMinutes ? formatHoursMinutes(entry.breakMinutes) : "—"}</td>
                <td className="nowrap">
                  {entry.clockOut ? formatHoursMinutes(workedMinutes(entry)) : <LiveTimer since={entry.clockIn} />}
                </td>
                <td>
                  <span className={statusBadgeClass(entry.approvalStatus)}>{formatEnum(entry.approvalStatus)}</span>
                  {entry.jobId && !entry.billable && <span className="badge">Not billable</span>}
                  {entry.approvalStatus === "approved" && entry.approver && entry.approvedAt && (
                    <div className="row-sub">
                      by {entry.approver.fullName}, {formatShortDate(entry.approvedAt)}
                    </div>
                  )}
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
        ))}
      </table>
    </div>
  );
}
