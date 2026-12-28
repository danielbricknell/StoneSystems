"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { syncJobSchedule } from "@/lib/job-schedule";
import {
  businessTimeToDate,
  calendarDaysBetween,
  isDateString,
} from "@/lib/time";
import { WITH_TEAM, shiftVisit, teamNames, visitStart } from "@/lib/visits";

// Where something was dropped on the schedule: a person (or nobody, the
// "Unassigned" row), a day and, in Day view, a time (minutes after midnight,
// Eastern).
export type DropTarget = { userId: string | null; day: string; minutes?: number };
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

// Moves a visit to another day or time, for everyone on it. Dropped in someone
// else's row it swaps only the person whose row it was picked up from, and in
// the "Unassigned" row it takes that person off. It keeps its length, and its
// time of day unless a new one was chosen. `from.day` is the day it was picked
// up from, which matters for visits running over several days.
export async function moveVisit(
  visitId: string,
  from: { userId: string | null; day: string },
  target: DropTarget,
): Promise<DropResult> {
  await requirePermission("edit_jobs");
  if (!validTarget(target) || !isDateString(from.day)) return { ok: false, message: "That isn't a valid date." };

  const moved = await prisma.$transaction(async (tx) => {
    const visit = await tx.appointment.findUnique({ where: { id: visitId }, include: WITH_TEAM });
    if (!visit) return "That visit no longer exists.";
    const onIt = (userId: string) => visit.team.some((member) => member.userId === userId);
    if (from.userId ? !onIt(from.userId) : visit.team.length > 0) {
      return "Someone else just changed who's on that visit. Try again.";
    }

    if (target.userId !== from.userId) {
      if (target.userId) {
        const person = await tx.user.findFirst({ where: { id: target.userId, active: true } });
        if (!person) return "That team member is no longer active.";
        if (onIt(person.id)) return `${person.fullName} is already on that visit. Open it to change the team.`;
      }
      if (from.userId) await tx.appointmentMember.deleteMany({ where: { appointmentId: visitId, userId: from.userId } });
      if (target.userId) {
        await tx.appointmentMember.create({ data: { appointmentId: visitId, userId: target.userId } });
      }
    }
    const saved = await tx.appointment.update({
      where: { id: visitId },
      data: shiftVisit(
        visit,
        calendarDaysBetween(from.day, target.day),
        target.minutes === undefined ? undefined : clock(target.minutes),
      ),
      include: WITH_TEAM,
    });
    await syncJobSchedule(tx, visit.jobId);
    return saved;
  });
  if (typeof moved === "string") return { ok: false, message: moved };
  refresh(moved.jobId);
  return { ok: true, message: `Saved: ${teamNames(moved.team)}, ${visitStart(moved)}.` };
}

// Books a visit for a job dragged in from the unscheduled list.
export async function bookJob(jobId: string, target: DropTarget): Promise<DropResult> {
  await requirePermission("edit_jobs");
  if (!validTarget(target)) return { ok: false, message: "That isn't a valid date." };
  const settings = await getSetting("schedule.view");
  const [job, person] = await Promise.all([
    prisma.job.findUnique({ where: { id: jobId } }),
    target.userId ? prisma.user.findFirst({ where: { id: target.userId, active: true } }) : null,
  ]);
  if (!job) return { ok: false, message: "That job no longer exists." };
  if (target.userId && !person) return { ok: false, message: "That team member is no longer active." };

  const time = target.minutes === undefined ? settings.visitStart : clock(target.minutes);
  const startTime = businessTimeToDate(target.day, time);
  const endTime = new Date(startTime.getTime() + settings.visitMinutes * 60_000);
  const visit = await prisma.$transaction(async (tx) => {
    const created = await tx.appointment.create({
      data: { jobId, startTime, endTime, team: { create: person ? [{ userId: person.id }] : [] } },
      include: WITH_TEAM,
    });
    await syncJobSchedule(tx, jobId);
    return created;
  });
  refresh(jobId);
  return { ok: true, message: `Scheduled "${job.title}": ${teamNames(visit.team)}, ${visitStart(visit)}.` };
}
