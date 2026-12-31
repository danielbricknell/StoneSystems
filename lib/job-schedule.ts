import { randomUUID } from "node:crypto";
import { JobStatus, Prisma } from "@prisma/client";
import { planVisits, storedSchedule, timesOn, type VisitSchedule } from "./recurrence";
import { visitIsBilled } from "./recurring-billing";
import { businessDateString } from "./time";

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
  const job = await tx.job.findUniqueOrThrow({ where: { id: jobId }, select: { status: true, visitSchedule: true } });

  const hasVisits = span._count > 0;
  let status = job.status;
  if (hasVisits && status === JobStatus.new) status = JobStatus.scheduled;
  if (!hasVisits && status === JobStatus.scheduled) status = JobStatus.new;

  // A recurring job runs for as long as its schedule, also after its last
  // visit; an "As needed" one has dates without having visits.
  const schedule = storedSchedule(job.visitSchedule);
  const term = schedule && (hasVisits || !schedule.repeat) ? { start: timesOn(schedule.start, null).startTime, end: timesOn(schedule.last, null).endTime } : null;
  const dates = (...all: (Date | null | undefined)[]) => all.filter((date): date is Date => !!date).map(Number);
  const starts = dates(term?.start, span._min.startTime);
  const ends = dates(term?.end, span._max.endTime);
  await tx.job.update({
    where: { id: jobId },
    data: {
      scheduledStart: starts.length > 0 ? new Date(Math.min(...starts)) : null,
      scheduledEnd: ends.length > 0 ? new Date(Math.max(...ends)) : null,
      status,
    },
  });
}

/**
 * Gives a recurring job its schedule and makes its visits. With visits there
 * already it's Jobber's "Update Incomplete Visits": see planVisits.
 */
export async function setVisitSchedule(
  tx: Prisma.TransactionClient,
  jobId: string,
  schedule: VisitSchedule,
  { instructions, userIds }: { instructions: string | null; userIds: string[] },
) {
  await tx.$queryRaw`SELECT 1 FROM jobs WHERE id = ${jobId}::uuid FOR UPDATE`; // a double click makes them once
  const visits = await tx.appointment.findMany({ where: { jobId }, orderBy: { startTime: "asc" }, include: { invoices: { select: { status: true } } } });
  const plan = planVisits(
    schedule,
    visits.map((v) => ({ id: v.id, day: v.startTime && businessDateString(v.startTime), done: v.status === "done" || visitIsBilled(v) })),
  );
  await tx.appointment.deleteMany({ where: { id: { in: plan.remove } } });
  for (const { id, day } of plan.update) {
    const times = timesOn(day, schedule.times);
    const now = visits.find((v) => v.id === id)!;
    if (+now.startTime! !== +times.startTime || +now.endTime! !== +times.endTime || now.allDay !== times.allDay) {
      await tx.appointment.update({ where: { id }, data: times });
    }
  }
  const kept = plan.update.map(({ id }) => id);
  await tx.appointment.updateMany({ where: { id: { in: kept } }, data: { instructions } });
  await tx.appointmentMember.deleteMany({ where: { appointmentId: { in: kept } } });
  const made = plan.create.map((day) => ({ id: randomUUID(), jobId, ...timesOn(day, schedule.times), instructions }));
  await tx.appointment.createMany({ data: made });
  await tx.appointmentMember.createMany({
    data: [...kept, ...made.map(({ id }) => id)].flatMap((appointmentId) => userIds.map((userId) => ({ appointmentId, userId }))),
  });
  await tx.job.update({ where: { id: jobId }, data: { visitSchedule: schedule } });
  await syncJobSchedule(tx, jobId);
}
