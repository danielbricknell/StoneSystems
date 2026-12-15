import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { toBusinessDateTimeInput } from "@/lib/time";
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
    .findFirst({ where: { id: params.visitId, jobId: params.id }, include: { job: true } })
    .catch(() => null);
  if (!visit) notFound();
  const team = await prisma.user.findMany({
    where: { OR: [{ active: true, email: { not: SYSTEM_USER_EMAIL } }, { id: visit.userId }] },
    orderBy: { fullName: "asc" },
  });

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Visit</h1>
      </div>
      <p className="meta">{visit.job.title}</p>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not saved. The visit has to end after it starts.
        </p>
      )}
      <form action={updateAppointment.bind(null, visit.id, visit.jobId)}>
        <div className="card">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="userId">Team member</label>
              <select id="userId" name="userId" defaultValue={visit.userId}>
                {team.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="startTime">Start</label>
              <input
                id="startTime"
                name="startTime"
                type="datetime-local"
                required
                defaultValue={toBusinessDateTimeInput(visit.startTime)}
              />
            </div>
            <div className="field">
              <label htmlFor="endTime">End</label>
              <input
                id="endTime"
                name="endTime"
                type="datetime-local"
                required
                defaultValue={toBusinessDateTimeInput(visit.endTime)}
              />
            </div>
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
