// Applies changes made offline on a phone (notes, clock in/out). Server-only.
//
// Every change carries the phone's own id, saved on the record it creates or
// updates, so a sync that's retried (e.g. the signal dropped before the reply
// arrived) never applies anything twice. Nothing is silently dropped: when a
// change clashes with what happened meanwhile, it's still saved and the time
// entry is flagged for the office to review on Timesheets.

import { visitsChanged } from "./job-billing";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { loadAccess } from "./load-access";
import { allows } from "./permission-rules";
import { formatDateTime } from "./time";
import { onJob, onRequest } from "./time-work";
import { CLOCK_TOLERANCE_MS, GENERAL_WORK, createTimer, joinReasons, lockTimers, openTimers, switchTimer } from "./timers";

export type FieldChange =
  | { id: string; userId: string; type: "note"; jobId: string; body: string; at: string }
  | { id: string; userId: string; type: "clock-in"; jobId: string | null; requestId?: string | null; at: string } // neither: General time
  // Complete Visit / Mark incomplete on a visit I'm on, for everyone on it.
  | {
      id: string;
      userId: string;
      type: "visit-status";
      jobId: string;
      at: string;
      appointmentId: string;
      status: "done" | "scheduled";
    }
  // The same for a request's assessment.
  | {
      id: string;
      userId: string;
      type: "assessment-status";
      jobId?: null;
      at: string;
      assessmentId: string;
      status: "done" | "scheduled";
    }
  | {
      id: string;
      userId: string;
      type: "clock-out";
      jobId?: string | null; // none for time on a request or under a category
      requestId?: string | null;
      at: string;
      // Which entry to close: one that was already on the server, or one
      // clocked in offline (its clock-in change id).
      timeEntryId?: string;
      clockInChangeId?: string;
      // What the person did: stopped a job's timer and went back to General
      // time (that new entry gets this change's id as its clock-in id), or
      // went off the clock. Not sent by copies of the app from before General.
      then?: "general" | "off";
    };

export type ChangeResult = {
  id: string;
  // retry: a temporary server problem; the phone keeps it and tries again.
  status: "applied" | "duplicate" | "rejected" | "retry";
  message?: string;
};

// Phones' clocks can be a little off; a time further ahead than this is
// treated as wrong (technical constant, not a business setting).
const FUTURE_TOLERANCE_MS = CLOCK_TOLERANCE_MS;
const MAX_NOTE_LENGTH = 10_000;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseChange(raw: unknown): FieldChange | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const ok = (v: unknown) => typeof v === "string" && UUID.test(v);
  if (!ok(c.id) || !ok(c.userId) || typeof c.at !== "string") return null;
  // Everything is about a job, except timers for a request, General or a category, and assessments.
  const without = c.type === "clock-in" || c.type === "clock-out" || c.type === "assessment-status";
  if (!ok(c.jobId) && !(without && c.jobId == null)) return null;
  if (c.requestId != null && (!ok(c.requestId) || c.jobId != null)) return null;
  if (Number.isNaN(Date.parse(c.at))) return null;
  if (c.type === "note") {
    return typeof c.body === "string" && c.body.trim() ? (c as FieldChange) : null;
  }
  if (c.type === "clock-in") return c as FieldChange;
  if (c.type === "visit-status") {
    return ok(c.appointmentId) && (c.status === "done" || c.status === "scheduled") ? (c as FieldChange) : null;
  }
  if (c.type === "assessment-status") {
    return c.jobId == null && ok(c.assessmentId) && (c.status === "done" || c.status === "scheduled") ? (c as FieldChange) : null;
  }
  if (c.type === "clock-out") {
    if (c.timeEntryId !== undefined && !ok(c.timeEntryId)) return null;
    if (c.clockInChangeId !== undefined && !ok(c.clockInChangeId)) return null;
    if (c.then !== undefined && c.then !== "general" && c.then !== "off") return null;
    return c.timeEntryId || c.clockInChangeId ? (c as FieldChange) : null;
  }
  return null;
}

// The phone's time, unless it's in the future (then now, flagged).
export function changeTime(at: string, now: Date): { time: Date; problem: string | null } {
  const time = new Date(at);
  if (time.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
    return { time: now, problem: `The phone's clock was ahead (it said ${formatDateTime(time)}); the sync time was used.` };
  }
  return { time, problem: null };
}

async function applyOne(userId: string, change: FieldChange, now: Date): Promise<ChangeResult> {
  const { id } = change;
  const access = await loadAccess(userId);
  const allowed =
    change.type === "note" ? allows(access, "notes", "edit")
    : change.type === "visit-status" || change.type === "assessment-status" ? allows(access, "schedule", "complete_own")
    : change.type === "clock-out" ? true // anyone may stop their own timer
    : allows(access, "time", "own_timers");
  if (!allowed) return { id, status: "rejected", message: "You don't have permission to do that." };
  if (change.userId !== userId) {
    return { id, status: "rejected", message: "This change was made by someone else." };
  }
  if (change.jobId) {
    const job = await prisma.job.findUnique({ where: { id: change.jobId }, select: { id: true } });
    if (!job) return { id, status: "rejected", message: "The job no longer exists." };
  }

  if (change.type === "clock-in" && change.requestId) {
    const request = await prisma.serviceRequest.findUnique({ where: { id: change.requestId }, select: { id: true } });
    if (!request) return { id, status: "rejected", message: "The request no longer exists." };
  }

  if (change.type === "note") {
    if (await prisma.jobNote.findUnique({ where: { clientChangeId: id } })) return { id, status: "duplicate" };
    const { time } = changeTime(change.at, now);
    await prisma.jobNote.create({
      data: {
        jobId: change.jobId,
        userId,
        body: change.body.trim().slice(0, MAX_NOTE_LENGTH),
        clientChangeId: id,
        createdAt: time,
      },
    });
    return { id, status: "applied" };
  }

  if (change.type === "visit-status") {
    const visit = await prisma.appointment.findUnique({
      where: { id: change.appointmentId },
      include: { team: { where: { userId } } },
    });
    if (!visit || visit.team.length === 0 || visit.jobId !== change.jobId) {
      return { id, status: "rejected", message: "The visit wasn't found (it may have been removed)." };
    }
    // Setting the same status twice is harmless, so a retry needs no id.
    if (visit.status !== change.status) {
      await prisma.$transaction(async (tx) => {
        await tx.appointment.update({ where: { id: visit.id }, data: { status: change.status } });
        await visitsChanged(tx, visit.jobId);
      });
    }
    return { id, status: "applied" };
  }

  if (change.type === "assessment-status") {
    const done = change.status === "done";
    const assessment = await prisma.assessment.findUnique({
      where: { id: change.assessmentId },
      include: { request: true, team: { where: { userId } } },
    });
    if (!assessment || assessment.team.length === 0) {
      return { id, status: "rejected", message: "The assessment wasn't found (it may have been removed)." };
    }
    if (done === (assessment.completedAt !== null)) return { id, status: "applied" };
    if (!done && assessment.request.status !== "new") {
      return { id, status: "rejected", message: "The request has already been converted or archived." };
    }
    const { time } = changeTime(change.at, now);
    await prisma.assessment.update({ where: { id: assessment.id }, data: { completedAt: done ? time : null } });
    return { id, status: "applied" };
  }

  if (change.type === "clock-in") {
    return prisma.$transaction(async (tx): Promise<ChangeResult> => {
      await lockTimers(tx, userId);
      if (await tx.timeEntry.findUnique({ where: { clockInChangeId: id } })) return { id, status: "duplicate" };
      const { time, problem } = changeTime(change.at, now);
      const work = change.jobId ? onJob(change.jobId) : change.requestId ? onRequest(change.requestId) : GENERAL_WORK;
      await switchTimer(tx, userId, work, time, { clockInChangeId: id, reviewReason: problem });
      return { id, status: "applied" };
    });
  }

  // General time only goes on for who may still track time.
  const stop = allows(access, "time", "own_timers") ? change : { ...change, then: "off" as const };
  return prisma.$transaction((tx) => applyClockOut(tx, userId, stop, now));
}

async function applyClockOut(
  tx: Prisma.TransactionClient,
  userId: string,
  change: Extract<FieldChange, { type: "clock-out" }>,
  now: Date,
): Promise<ChangeResult> {
  const { id } = change;
  await lockTimers(tx, userId);
  if (await tx.timeEntry.findUnique({ where: { clockOutChangeId: id } })) return { id, status: "duplicate" };
  const { time, problem } = changeTime(change.at, now);
  const entry = await tx.timeEntry.findUnique({
    where: change.timeEntryId ? { id: change.timeEntryId } : { clockInChangeId: change.clockInChangeId! },
  });
  const found = entry?.userId === userId ? entry : null;
  // Timers the phone may not have known about, e.g. started on the website.
  const others = (await openTimers(tx, userId)).filter((e) => e.id !== found?.id && e.clockIn <= time);

  // Off the clock means every timer stops, not only the one the phone knew.
  if (change.then === "off") {
    for (const other of others) {
      await tx.timeEntry.update({
        where: { id: other.id },
        data: { clockOut: time, reviewReason: joinReasons(other.reviewReason, problem) },
      });
    }
  }
  const stoppedOthers = change.then === "off" && others.length > 0;

  if (!found) {
    return stoppedOthers
      ? { id, status: "applied" }
      : { id, status: "rejected", message: "The time entry to clock out of wasn't found." };
  }

  if (found.clockOut) {
    // Already clocked out (e.g. from another device): keep that time, but
    // record the offline one for the office.
    // Approved time goes back to be looked at again.
    await tx.timeEntry.update({
      where: { id: found.id },
      data: {
        clockOutChangeId: id,
        ...(stoppedOthers ? {} : { approvalStatus: "pending", approvedBy: null, approvedAt: null }),
        reviewReason: joinReasons(
          found.reviewReason,
          stoppedOthers ? null : `Also clocked out offline at ${formatDateTime(time)}; kept the earlier clock-out.`,
        ),
      },
    });
    // The phone went on showing General time, so that time is kept too.
    if (change.then === "general" && others.length === 0) {
      await createTimer(tx, userId, GENERAL_WORK, time, {
        clockInChangeId: id,
        reviewReason: "Went back to General time offline, after already being clocked out on another device.",
      });
    }
    return { id, status: "applied" };
  }

  const beforeClockIn = time < found.clockIn;
  const end = beforeClockIn ? found.clockIn : time;
  await tx.timeEntry.update({
    where: { id: found.id },
    data: {
      clockOut: end,
      clockOutChangeId: id,
      reviewReason: joinReasons(
        found.reviewReason,
        problem,
        beforeClockIn ? `The phone's clock-out time (${formatDateTime(time)}) was before the clock-in.` : null,
      ),
    },
  });
  if (change.then === "general") await createTimer(tx, userId, GENERAL_WORK, end, { clockInChangeId: id });
  return { id, status: "applied" };
}

/** Applies changes in order. A change that fails doesn't stop the rest. */
export async function applyFieldChanges(userId: string, raw: unknown[], now = new Date()) {
  const results: ChangeResult[] = [];
  for (const item of raw) {
    const change = parseChange(item);
    const id = item && typeof item === "object" ? String((item as { id?: unknown }).id ?? "") : "";
    if (!change) {
      results.push({ id, status: "rejected", message: "The change couldn't be read." });
      continue;
    }
    try {
      results.push(await applyOne(userId, change, now));
    } catch (err) {
      // A unique-id clash means another sync applied it at the same moment.
      const code = (err as { code?: string }).code;
      results.push(code === "P2002" ? { id, status: "duplicate" } : { id, status: "retry" });
    }
  }
  return results;
}
