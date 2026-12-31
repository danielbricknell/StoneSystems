import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { getSetting } from "@/lib/settings";
import { SCHEDULE_PROBLEMS, storedSchedule, type VisitSchedule } from "@/lib/recurrence";
import { businessDateString, toBusinessDateTimeInput } from "@/lib/time";
import { hasDate, usualHours } from "@/lib/visits";
import { visitIsOpen } from "@/lib/work-status";
import { RecurringFields } from "@/components/RecurringFields";
import { SubmitButton } from "@/components/SubmitButton";
import { TeamPicker } from "@/components/TeamPicker";
import { updateIncompleteVisits } from "../../actions";

// Jobber's "Edit All Visits" of a recurring job.
export default async function EditAllVisitsPage({ params, searchParams }: { params: { id: string }; searchParams: { error?: string } }) {
  await requirePermissionOrRedirect("edit_jobs", "/jobs");
  const job = await prisma.job
    .findFirst({ where: { id: params.id, type: "recurring" }, include: { appointments: { orderBy: { startTime: "asc" }, include: { team: true } } } })
    .catch(() => null);
  if (!job) notFound();

  // What the form starts with is on the next visit, or else on the last one.
  const dated = job.appointments.filter(hasDate);
  const like = dated.find(visitIsOpen) ?? dated.at(-1);
  const onIt = like?.team.map((member) => member.userId) ?? [];
  const [team, settings] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ active: true, email: { not: SYSTEM_USER_EMAIL } }, { id: { in: onIt } }] },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
    getSetting("schedule.view"),
  ]);
  // One without a stored schedule: from its dates and that visit's hours.
  const clock = (date: Date) => toBusinessDateTimeInput(date).slice(11);
  const guess: VisitSchedule | undefined =
    like && job.scheduledStart && job.scheduledEnd
      ? {
          start: businessDateString(job.scheduledStart),
          last: businessDateString(job.scheduledEnd),
          times: like.allDay ? null : { start: clock(like.startTime), end: clock(like.endTime) },
          repeat: { every: 1, unit: "week", weekdays: [] },
        }
      : undefined;

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>{job.appointments.length > 0 ? "Edit All Visits" : "Schedule Visits"}</h1>
      </div>
      <p className="meta">
        Job #{job.number} {job.title}
      </p>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not saved. {SCHEDULE_PROBLEMS[searchParams.error] ?? "Check the schedule."}
        </p>
      )}
      <form action={updateIncompleteVisits.bind(null, job.id)}>
        <div className="card stack">
          <RecurringFields
            saved={storedSchedule(job.visitSchedule) ?? guess}
            usual={usualHours(settings)}
            today={businessDateString()}
            months={settings.recurringMonths}
          />
          <TeamPicker team={team} selected={onIt} />
          <div className="field">
            <label htmlFor="instructions">Visit instructions</label>
            <textarea id="instructions" name="instructions" rows={3} defaultValue={like?.instructions ?? ""} />
          </div>
          {job.appointments.length > 0 && (
            <p className="notice notice-warning">
              Completed visits stay as they are. Visits that aren&apos;t completed are changed to follow this schedule, also
              ones you moved or changed by themselves.
            </p>
          )}
        </div>
        <div className="form-footer">
          <Link href={`/jobs/${job.id}`} className="btn btn-secondary">
            Cancel
          </Link>
          <SubmitButton>{job.appointments.length > 0 ? "Update Incomplete Visits" : "Save Visits"}</SubmitButton>
        </div>
      </form>
    </main>
  );
}
