"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { syncJobSchedule } from "@/lib/job-schedule";
import {
  addCalendarDays,
  businessDateString,
  businessTimeToDate,
  calendarDaysBetween,
  formatDateTime,
  isDateString,
  toBusinessDateTimeInput,
} from "@/lib/time";

// Where something was dropped on the schedule: a person, a day and, in Day
// view, a time (minutes after midnight, Eastern).
export type DropTarget = { userId: string; day: string; minutes?: number };
export type DropResult = { ok: boolean; message: string };

function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function validTarget(target: DropTarget): boolean {
  const { minutes } = target;
  return (
    isDateString(target.day) &&
    (minutes === undefined || (Number.isInteger(minutes) && minutes >= 0 && minutes < 24 * 60))
  );
}

function refresh(jobId: string) {
  revalidatePath("/schedule");
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${jobId}`);
}

// Moves a visit to another day, time or person. It keeps its length, and its
// time of day unless a new one was chosen. `fromDay` is the day it was picked
// up from, which matters for visits running over several days.
export async function moveVisit(visitId: string, fromDay: string, target: DropTarget): Promise<DropResult> {
  await requirePermission("edit_jobs");
  if (!validTarget(target) || !isDateString(fromDay)) return { ok: false, message: "That isn't a valid date." };
  const [visit, person] = await Promise.all([
    prisma.appointment.findUnique({ where: { id: visitId } }),
    prisma.user.findFirst({ where: { id: target.userId, active: true } }),
  ]);
  if (!visit) return { ok: false, message: "That visit no longer exists." };
  if (!person) return { ok: false, message: "That team member is no longer active." };

  const startDay = businessDateString(visit.startTime);
  const day = addCalendarDays(startDay, calendarDaysBetween(fromDay, target.day));
  const time = target.minutes === undefined ? toBusinessDateTimeInput(visit.startTime).slice(11) : clock(target.minutes);
  const startTime = businessTimeToDate(day, time);
  const endTime = new Date(startTime.getTime() + (visit.endTime.getTime() - visit.startTime.getTime()));

  await prisma.$transaction(async (tx) => {
    await tx.appointment.update({ where: { id: visit.id }, data: { userId: person.id, startTime, endTime } });
    await syncJobSchedule(tx, visit.jobId);
  });
  refresh(visit.jobId);
  return { ok: true, message: `Moved to ${person.fullName}, ${formatDateTime(startTime)}.` };
}

// Books a visit for a job dragged in from the unscheduled list.
export async function bookJob(jobId: string, target: DropTarget): Promise<DropResult> {
  await requirePermission("edit_jobs");
  if (!validTarget(target)) return { ok: false, message: "That isn't a valid date." };
  const settings = await getSetting("schedule.view");
  const [job, person] = await Promise.all([
    prisma.job.findUnique({ where: { id: jobId } }),
    prisma.user.findFirst({ where: { id: target.userId, active: true } }),
  ]);
  if (!job) return { ok: false, message: "That job no longer exists." };
  if (!person) return { ok: false, message: "That team member is no longer active." };

  const time = target.minutes === undefined ? settings.visitStart : clock(target.minutes);
  const startTime = businessTimeToDate(target.day, time);
  const endTime = new Date(startTime.getTime() + settings.visitMinutes * 60_000);
  await prisma.$transaction(async (tx) => {
    await tx.appointment.create({ data: { jobId, userId: person.id, startTime, endTime } });
    await syncJobSchedule(tx, jobId);
  });
  refresh(jobId);
  return { ok: true, message: `Scheduled "${job.title}" for ${person.fullName}, ${formatDateTime(startTime)}.` };
}
