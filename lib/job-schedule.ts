import { JobStatus, Prisma } from "@prisma/client";

// Keeps a job's "Scheduled" dates and status in step with its visits
// (appointments), the way Jobber does: booking the first visit moves a new
// job to Scheduled, and removing the last visit moves it back to New.
// Statuses further along (in progress, completed, invoiced, closed) are never
// changed here.
export async function syncJobSchedule(tx: Prisma.TransactionClient, jobId: string) {
  const span = await tx.appointment.aggregate({
    where: { jobId, startTime: { not: null } }, // one without a date isn't scheduled yet
    _min: { startTime: true },
    _max: { endTime: true },
    _count: true,
  });
  const job = await tx.job.findUniqueOrThrow({ where: { id: jobId }, select: { status: true } });

  const hasVisits = span._count > 0;
  let status = job.status;
  if (hasVisits && status === JobStatus.new) status = JobStatus.scheduled;
  if (!hasVisits && status === JobStatus.scheduled) status = JobStatus.new;

  await tx.job.update({
    where: { id: jobId },
    data: {
      scheduledStart: hasVisits ? span._min.startTime : null,
      scheduledEnd: hasVisits ? span._max.endTime : null,
      status,
    },
  });
}
