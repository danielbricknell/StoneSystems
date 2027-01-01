import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { LiveTimer } from "@/components/LiveTimer";
import { statusBadgeClass } from "@/lib/format";
import { formatHoursMinutes, regularMinutes, workedMinutes } from "@/lib/hours";
import { businessDateString, formatShortDate, formatTime } from "@/lib/time";
import { editStartHref } from "@/lib/time-back";
import { APPROVAL_LABELS, isBreak, workHref, workTitle } from "@/lib/time-work";
import { needsReview } from "@/lib/time-approval";
import { approveEntry, undoEntryApproval } from "./actions";
import { RowApproval } from "./RowApproval";
import { ReviewFlag } from "./ReviewFlag";

/** What a time entry has to be loaded with to be listed here. */
export const entryDetails = {
  job: { include: { customer: true } },
  request: { include: { matchedCustomer: true } },
  approver: { select: { fullName: true } },
} satisfies Prisma.TimeEntryInclude;

type Entry = Prisma.TimeEntryGetPayload<{ include: typeof entryDetails }>;

// Time on a request is always on its assessment.
function customerOf({ job, request }: Entry): string | undefined {
  if (!request) return job?.customer.name;
  const name = request.matchedCustomer?.name ?? request.customerName;
  return name ? `${name} · Assessment` : "Assessment";
}

// Jobber-style: the day once, then just the times. A time on another day than
// the start (overnight shift) also shows its date.
function formatBeside(clockIn: Date, other: Date): string {
  if (businessDateString(clockIn) === businessDateString(other)) return formatTime(other);
  return `${formatShortDate(other)}, ${formatTime(other)}`;
}

// One person's time entries, under a heading per day when days have a label.
// People who approve time can approve each row; `loadedAt` is when the entries
// were read, so they only approve what they've seen. `back` is where Edit
// returns to.
export function EntriesTable({
  days,
  canApprove,
  canType = true,
  loadedAt,
  back,
}: {
  days: { label?: string; entries: Entry[] }[];
  canApprove: boolean;
  canType?: boolean; // may change times, not only use the timer
  loadedAt: string;
  back?: string;
}) {
  return (
    <div className="table-scroll entries-scroll">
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
                <th colSpan={3}>{formatHoursMinutes(regularMinutes(day.entries))}</th>
              </tr>
            )}
            {day.entries.map((entry) => (
              <tr key={entry.id}>
                <td className="cell-text">
                  {workHref(entry) ? <Link href={workHref(entry)!}>{workTitle(entry)}</Link> : workTitle(entry)}
                  <div className="row-sub">{entry.notes ?? customerOf(entry)}</div>
                  {isBreak(entry) && <div className="row-sub">Excluded from regular time</div>}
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
                  {!entry.clockOut ? (
                    <LiveTimer since={entry.clockIn} />
                  ) : isBreak(entry) ? (
                    `(${formatHoursMinutes(workedMinutes(entry))})`
                  ) : (
                    formatHoursMinutes(workedMinutes(entry))
                  )}
                </td>
                <td>
                  <span className={statusBadgeClass(entry.approvalStatus)}>{APPROVAL_LABELS[entry.approvalStatus]}</span>
                  {entry.jobId && !entry.billable && <span className="badge">Not billable</span>}
                  {entry.approvalStatus === "approved" && entry.approver && entry.approvedAt && (
                    <div className="row-sub">
                      by {entry.approver.fullName}, {formatShortDate(entry.approvedAt)}
                    </div>
                  )}
                  <ReviewFlag reason={entry.reviewReason} settled={!needsReview(entry)} />
                </td>
                <td className="row-actions">
                  {canApprove && entry.clockOut && entry.approvalStatus === "pending" && (
                    <RowApproval
                      action={approveEntry.bind(null, entry.id, loadedAt)}
                      label={needsReview(entry) ? "Looks right" : "Approve"}
                      primary
                    />
                  )}
                  {canApprove && entry.approvalStatus === "approved" && (
                    <RowApproval action={undoEntryApproval.bind(null, entry.id)} label="Undo approval" />
                  )}
                  {canType && (canApprove || entry.approvalStatus !== "approved") && (
                    <Link href={back ? editStartHref(entry.id, back) : `/time/${entry.id}`} className="btn-text">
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
