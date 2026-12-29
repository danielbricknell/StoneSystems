import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { getSetting } from "@/lib/settings";
import { businessDateString, toBusinessDateTimeInput } from "@/lib/time";
import { hasDate, usualHours } from "@/lib/visits";
import { TeamPicker } from "@/components/TeamPicker";
import { VisitTimeFields } from "@/components/VisitTimeFields";
import { ConfirmButton } from "@/components/ConfirmButton";
import { removeAppointment, updateAppointment } from "../../../actions";

const STATUSES = [
  { value: "scheduled", label: "Scheduled" },
  { value: "confirmed", label: "Confirmed" },
  { value: "en_route", label: "On the way" },
  { value: "done", label: "Completed" },
  { value: "no_show", label: "No show" },
];

export default async function EditVisitPage({
  params,
  searchParams,
}: {
  params: { id: string; visitId: string };
  searchParams: { error?: string };
}) {
  await requirePermissionOrRedirect("edit_jobs", "/jobs");
  const visit = await prisma.appointment
    .findFirst({ where: { id: params.visitId, jobId: params.id }, include: { job: true, team: true } })
    .catch(() => null);
  if (!visit) notFound();
  const onIt = visit.team.map((member) => member.userId);
  const [team, settings] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ active: true, email: { not: SYSTEM_USER_EMAIL } }, { id: { in: onIt } }] },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
    getSetting("schedule.view"),
  ]);
  // An Anytime visit has only dates; given a time later, it starts from the usual ones.
  const usual = usualHours(settings);
  const input = (date: Date, time: string) =>
    visit.allDay ? `${businessDateString(date)}T${time}` : toBusinessDateTimeInput(date);

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Visit</h1>
      </div>
      <p className="meta">{visit.job.title}</p>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not saved. The visit needs a start, and an end after it.
        </p>
      )}
      <form action={updateAppointment.bind(null, visit.id, visit.jobId)}>
        <div className="card stack">
          <VisitTimeFields
            start={hasDate(visit) ? input(visit.startTime, usual.start) : ""}
            end={hasDate(visit) ? input(visit.endTime, usual.end) : ""}
            later={!hasDate(visit)}
            anytime={visit.allDay}
            usual={usual}
          />
          <TeamPicker team={team} selected={onIt} />
          <div className="field">
            <label htmlFor="instructions">Visit instructions</label>
            <textarea id="instructions" name="instructions" rows={3} defaultValue={visit.instructions ?? ""} />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="status">Status</label>
              <select id="status" name="status" defaultValue={visit.status}>
                {STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="form-footer">
          <Link href={`/jobs/${visit.jobId}`} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save Visit
          </button>
        </div>
      </form>
      <ConfirmButton
        action={removeAppointment.bind(null, visit.id, visit.jobId)}
        label="Delete Visit"
        question="Delete this visit?"
      />
    </main>
  );
}
