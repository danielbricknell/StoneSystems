import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { allows, type Access } from "@/lib/permission-rules";
import { DateWithTime } from "@/components/DateWithTime";
import { LiveTimer } from "@/components/LiveTimer";
import { statusBadgeClass } from "@/lib/format";
import { formatHoursMinutes, regularMinutes, workedMinutes } from "@/lib/hours";
import { laborCost } from "@/lib/job-costs";
import { money } from "@/lib/money";
import { formatTime } from "@/lib/time";
import { editStartHref } from "@/lib/time-back";
import { APPROVAL_LABELS, WITH_WORK, isGeneral, workHref, workTitle, workValue, type Work } from "@/lib/time-work";
import { clockOut } from "./actions";

type Entry = Prisma.TimeEntryGetPayload<{ include: { user: true } }>;
type OpenEntry = Prisma.TimeEntryGetPayload<{ include: typeof WITH_WORK }>;

/** The Labor card of a job, or of a request (time on its assessment). */
export function LaborCard({
  work,
  entries,
  openEntry,
  clockIn,
  access,
  showCost,
  justStopped,
}: {
  work: Work;
  entries: Entry[];
  /** My running timer, whatever it's for. */
  openEntry: OpenEntry | null;
  /** Left out when nobody can clock in here any more. */
  clockIn?: () => Promise<void>;
  access: Access;
  showCost: boolean;
  /** The timer here was just stopped, and General time went on. */
  justStopped: boolean;
}) {
  const isJob = work.jobId !== null; // only time on a job can be billable
  const page = workHref(work)!;
  const openHref = openEntry && workHref(openEntry);
  const minutes = regularMinutes(entries);
  const total = entries.reduce((sum, entry) => sum + (laborCost(entry) ?? 0), 0);
  const missingRates = Array.from(
    new Set(entries.filter((entry) => laborCost(entry) === null).map((entry) => entry.user.fullName)),
  );
  // Afterwards General time goes on, for who may track time.
  const resumes = !!openEntry?.resumeGeneral && allows(access, "time", "own_timers");
  const timingHere = openEntry !== null && workValue(openEntry) === workValue(work);

  return (
    <div className="card">
      <p className="section-title">Labor</p>

      {entries.length === 0 ? (
        <p className="empty">No time logged yet.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Team member</th>
                <th>Clock In</th>
                <th>Clock Out</th>
                {isJob && <th>Billable</th>}
                <th>Status</th>
                <th className="num">Hours</th>
                {showCost && <th className="num">Cost</th>}
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const cost = showCost ? laborCost(entry) : null;
                return (
                  <tr key={entry.id}>
                    <td>{entry.user.fullName}</td>
                    <td className="nowrap"><DateWithTime at={entry.clockIn} /></td>
                    <td className="nowrap">
                      {entry.clockOut ? (
                        <DateWithTime at={entry.clockOut} />
                      ) : (
                        <>
                          In progress · <LiveTimer since={entry.clockIn} />
                        </>
                      )}
                    </td>
                    {isJob && <td>{entry.billable ? "Yes" : "No"}</td>}
                    <td>
                      <span className={statusBadgeClass(entry.approvalStatus)}>{APPROVAL_LABELS[entry.approvalStatus]}</span>
                    </td>
                    <td className="num">{entry.clockOut ? formatHoursMinutes(workedMinutes(entry)) : "—"}</td>
                    {showCost && (
                      <td className="num">{!entry.clockOut ? "—" : cost === null ? "No rate" : money(cost)}</td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={isJob ? 5 : 4} className="num">
                  <strong>Total</strong>
                </td>
                <td className="num">
                  <strong>{formatHoursMinutes(minutes)}</strong>
                </td>
                {showCost && (
                  <td className="num">
                    <strong>{money(total)}</strong>
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {showCost && missingRates.length > 0 && (
        <p className="meta no-print">
          No labor cost per hour is set for {missingRates.join(", ")}, so their time isn&apos;t in the cost. An admin can
          set it in Manage Team.
        </p>
      )}

      {timingHere ? (
        <div className="divider-top">
          <p className="timer-row">
            <LiveTimer since={openEntry.clockIn} className="live-timer-large" />
            <span className="meta">Clocked in at {formatTime(openEntry.clockIn)}</span>
            {allows(access, "time", "own") && (
              <Link href={editStartHref(openEntry.id, page)} className="btn-text">
                Edit start time
              </Link>
            )}
          </p>
          <form action={clockOut.bind(null, openEntry.id)} className="form-inline">
            <div className="field">
              <label htmlFor="breakMinutes">Break (minutes)</label>
              <input id="breakMinutes" name="breakMinutes" type="number" min="0" defaultValue="0" />
            </div>
            {isJob && (
              <div className="field field-inline">
                <input id="billable" name="billable" type="checkbox" defaultChecked />
                <label htmlFor="billable">Billable</label>
              </div>
            )}
            <div className="field">
              <label htmlFor="notes">Notes</label>
              <input id="notes" name="notes" />
            </div>
            {resumes && <input type="hidden" name="resume" value="on" />}
            <button type="submit" className="btn">
              {resumes ? "Stop Timer" : "Clock Out"}
            </button>
          </form>
          {resumes && (
            <p className="meta">You&apos;ll go back to General time. Done working? Use Clock Out at the top instead.</p>
          )}
        </div>
      ) : (
        (clockIn || (justStopped && openEntry && isGeneral(openEntry))) && (
          <div className="divider-top">
            {openEntry && isGeneral(openEntry) && justStopped ? (
              <p className="notice notice-warning" role="status">
                <strong>You&apos;re still on the clock.</strong> This {isJob ? "job" : "assessment"}&apos;s timer stopped
                and General time is running again. Clock out when you&apos;re done working.
              </p>
            ) : openEntry ? (
              <p className="meta">
                You&apos;re timing {openHref ? <Link href={openHref}>{workTitle(openEntry)}</Link> : workTitle(openEntry)}.
                Clocking in here stops that timer.
              </p>
            ) : null}
            {clockIn && (
              <form action={clockIn}>
                <button type="submit" className="btn">
                  Clock In
                </button>
              </form>
            )}
          </div>
        )
      )}
    </div>
  );
}
