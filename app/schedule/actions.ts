"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireLevel } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { syncJobSchedule } from "@/lib/job-schedule";
import {
  businessTimeToDate,
  calendarDaysBetween,
  isDateString,
} from "@/lib/time";
import { NO_DATE, WITH_TEAM, hasDate, shiftVisit, teamNames, visitStart, type AnyVisitTimes } from "@/lib/visits";
import { visitIsOpen } from "@/lib/work-status";

// Where something was dropped on the schedule: a person (or nobody, the
// "Unassigned" row), a day and, in Day view, a time (minutes after midnight,
// Eastern).
export type DropTarget = { userId: string | null; day: string; minutes?: number };
export type DropResult = { ok: boolean; message: string };
/** On the calendar: a job's visit, or a request's assessment. */
export type Booking = { kind: "visit" | "assessment"; id: string };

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

/** A new visit's times: the drop's day and time, else the usual hours from Settings. */
async function timesAt(target: DropTarget) {
  const settings = await getSetting("schedule.view");
  const startTime = businessTimeToDate(target.day, target.minutes === undefined ? settings.visitStart : clock(target.minutes));
  return { startTime, endTime: new Date(startTime.getTime() + settings.visitMinutes * 60_000), allDay: false };
}

function refresh(path: string) {
  revalidatePath("/schedule");
  revalidatePath(path.slice(0, path.lastIndexOf("/")));
  revalidatePath(path);
}

/** Reads and changes a visit or an assessment, which are booked the same way. */
function bookings(tx: Prisma.TransactionClient, { kind, id }: Booking) {
  if (kind === "assessment") {
    const find = async () => {
      const found = await tx.assessment.findUnique({ where: { id }, include: { ...WITH_TEAM, request: true } });
      const title = found?.request.title ?? found?.request.customerName ?? "The request";
      return found && { ...found, open: !found.completedAt, title, path: `/service-requests/${found.requestId}` };
    };
    return {
      find,
      add: (userId: string) => tx.assessmentMember.create({ data: { assessmentId: id, userId } }),
      remove: (userId: string) => tx.assessmentMember.deleteMany({ where: { assessmentId: id, userId } }),
      async save(times: AnyVisitTimes) {
        await tx.assessment.update({ where: { id }, data: times });
        return (await find())!;
      },
    };
  }
  const find = async () => {
    const found = await tx.appointment.findUnique({ where: { id }, include: { ...WITH_TEAM, job: true } });
    return found && { ...found, open: visitIsOpen(found), title: found.job.title, path: `/jobs/${found.jobId}` };
  };
  return {
    find,
    add: (userId: string) => tx.appointmentMember.create({ data: { appointmentId: id, userId } }),
    remove: (userId: string) => tx.appointmentMember.deleteMany({ where: { appointmentId: id, userId } }),
    async save(times: AnyVisitTimes) {
      const { jobId } = await tx.appointment.update({ where: { id }, data: times });
      await syncJobSchedule(tx, jobId);
      return (await find())!;
    },
  };
}

// Moves a visit to another day or time, for everyone on it. Dropped in someone
// else's row it swaps only the person whose row it was picked up from, and in
// the "Unassigned" row it takes that person off. It keeps its length, and its
// time of day unless a new one was chosen. `from.day` is the day it was picked
// up from, which matters for visits running over several days.
export async function moveVisit(
  booking: Booking,
  from: { userId: string | null; day: string },
  target: DropTarget,
): Promise<DropResult> {
  await requireLevel("schedule", "edit_all");
  if (!validTarget(target) || !isDateString(from.day)) return { ok: false, message: "That isn't a valid date." };

  const moved = await prisma.$transaction(async (tx) => {
    const here = bookings(tx, booking);
    const visit = await here.find();
    if (!visit) return "That visit no longer exists.";
    if (!hasDate(visit)) return "That visit no longer has a date. Drag it on from Unscheduled.";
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
      if (from.userId) await here.remove(from.userId);
      if (target.userId) await here.add(target.userId);
    }
    return here.save(
      shiftVisit(
        visit,
        calendarDaysBetween(from.day, target.day),
        target.minutes === undefined ? undefined : clock(target.minutes),
      ),
    );
  });
  if (typeof moved === "string") return { ok: false, message: moved };
  refresh(moved.path);
  return { ok: true, message: `Saved: ${teamNames(moved.team)}, ${visitStart(moved)}.` };
}

// Books a visit for a job dragged in from the unscheduled list.
export async function bookJob(jobId: string, target: DropTarget): Promise<DropResult> {
  await requireLevel("schedule", "edit_all");
  if (!validTarget(target)) return { ok: false, message: "That isn't a valid date." };
  const [times, job, person] = await Promise.all([
    timesAt(target),
    prisma.job.findUnique({ where: { id: jobId } }),
    target.userId ? prisma.user.findFirst({ where: { id: target.userId, active: true } }) : null,
  ]);
  if (!job) return { ok: false, message: "That job no longer exists." };
  if (target.userId && !person) return { ok: false, message: "That team member is no longer active." };

  const visit = await prisma.$transaction(async (tx) => {
    const created = await tx.appointment.create({
      data: { jobId, ...times, team: { create: person ? [{ userId: person.id }] : [] } },
      include: WITH_TEAM,
    });
    await syncJobSchedule(tx, jobId);
    return created;
  });
  refresh(`/jobs/${jobId}`);
  return { ok: true, message: `Scheduled "${job.title}": ${teamNames(visit.team)}, ${visitStart(visit)}.` };
}

// Gives a date to a visit dragged in from the unscheduled list. Whoever is on
// it stays; dropped in someone's row, that person joins them.
export async function scheduleVisit(booking: Booking, target: DropTarget): Promise<DropResult> {
  await requireLevel("schedule", "edit_all");
  if (!validTarget(target)) return { ok: false, message: "That isn't a valid date." };
  const times = await timesAt(target);

  const saved = await prisma.$transaction(async (tx) => {
    const here = bookings(tx, booking);
    const visit = await here.find();
    if (!visit) return "That visit no longer exists.";
    if (hasDate(visit)) return "Someone else just scheduled that visit.";
    const { userId } = target;
    if (userId && !visit.team.some((member) => member.userId === userId)) {
      const person = await tx.user.findFirst({ where: { id: userId, active: true } });
      if (!person) return "That team member is no longer active.";
      await here.add(userId);
    }
    return here.save(times);
  });
  if (typeof saved === "string") return { ok: false, message: saved };
  refresh(saved.path);
  return { ok: true, message: `Scheduled: ${teamNames(saved.team)}, ${visitStart(saved)}.` };
}

// Dragged back to the unscheduled list: the visit loses its date and time, and
// keeps its team and instructions.
export async function unscheduleVisit(booking: Booking): Promise<DropResult> {
  await requireLevel("schedule", "edit_all");
  const saved = await prisma.$transaction(async (tx) => {
    const here = bookings(tx, booking);
    const visit = await here.find();
    if (!visit) return "That visit no longer exists.";
    if (!visit.open) return "That visit is finished, so it keeps its date.";
    return here.save(NO_DATE);
  });
  if (typeof saved === "string") return { ok: false, message: saved };
  refresh(saved.path);
  return { ok: true, message: `"${saved.title}" is unscheduled again.` };
}
