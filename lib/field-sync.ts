// Applies changes made offline on a phone (notes, clock in/out). Server-only.
//
// Every change carries the phone's own id, saved on the record it creates or
// updates, so a sync that's retried (e.g. the signal dropped before the reply
// arrived) never applies anything twice. Nothing is silently dropped: when a
// change clashes with what happened meanwhile, it's still saved and the time
// entry is flagged for the office to review on Timesheets.

import { prisma } from "./prisma";
import { formatDateTime } from "./time";
import { workTitle } from "./time-work";

export type FieldChange =
  | { id: string; userId: string; type: "note"; jobId: string; body: string; at: string }
  | { id: string; userId: string; type: "clock-in"; jobId: string; at: string }
  // Complete Visit / Mark incomplete on one of my own visits.
  | {
      id: string;
      userId: string;
      type: "visit-status";
      jobId: string;
      at: string;
      appointmentId: string;
      status: "done" | "scheduled";
    }
  | {
      id: string;
      userId: string;
      type: "clock-out";
      jobId?: string | null; // none for time under a category
      at: string;
      // Which entry to close: one that was already on the server, or one
      // clocked in offline (its clock-in change id).
      timeEntryId?: string;
      clockInChangeId?: string;
    };

export type ChangeResult = {
  id: string;
  // retry: a temporary server problem; the phone keeps it and tries again.
  status: "applied" | "duplicate" | "rejected" | "retry";
  message?: string;
};

// Phones' clocks can be a little off; a time further ahead than this is
// treated as wrong (technical constant, not a business setting).
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_NOTE_LENGTH = 10_000;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseChange(raw: unknown): FieldChange | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const ok = (v: unknown) => typeof v === "string" && UUID.test(v);
  if (!ok(c.id) || !ok(c.userId) || typeof c.at !== "string") return null;
  // Everything is about a job, except clocking out of a category.
  if (!ok(c.jobId) && !(c.type === "clock-out" && c.jobId == null)) return null;
  if (Number.isNaN(Date.parse(c.at))) return null;
  if (c.type === "note") {
    return typeof c.body === "string" && c.body.trim() ? (c as FieldChange) : null;
  }
  if (c.type === "clock-in") return c as FieldChange;
  if (c.type === "visit-status") {
    return ok(c.appointmentId) && (c.status === "done" || c.status === "scheduled") ? (c as FieldChange) : null;
  }
  if (c.type === "clock-out") {
    if (c.timeEntryId !== undefined && !ok(c.timeEntryId)) return null;
    if (c.clockInChangeId !== undefined && !ok(c.clockInChangeId)) return null;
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

function joinReasons(...reasons: (string | null | undefined)[]) {
  const list = reasons.filter(Boolean);
  return list.length ? list.join(" ") : null;
}

async function applyOne(userId: string, change: FieldChange, now: Date): Promise<ChangeResult> {
  const { id } = change;
  if (change.userId !== userId) {
    return { id, status: "rejected", message: "This change was made by someone else." };
  }
  if (change.jobId) {
    const job = await prisma.job.findUnique({ where: { id: change.jobId }, select: { id: true } });
    if (!job) return { id, status: "rejected", message: "The job no longer exists." };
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
    const visit = await prisma.appointment.findUnique({ where: { id: change.appointmentId } });
    if (!visit || visit.userId !== userId || visit.jobId !== change.jobId) {
      return { id, status: "rejected", message: "The visit wasn't found (it may have been removed)." };
    }
    // Setting the same status twice is harmless, so a retry needs no id.
    if (visit.status !== change.status) {
      await prisma.appointment.update({ where: { id: visit.id }, data: { status: change.status } });
    }
    return { id, status: "applied" };
  }

  if (change.type === "clock-in") {
    if (await prisma.timeEntry.findUnique({ where: { clockInChangeId: id } })) return { id, status: "duplicate" };
    const { time, problem } = changeTime(change.at, now);
    const open = await prisma.timeEntry.findFirst({
      where: { userId, clockOut: null },
      include: { job: { select: { title: true } } },
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { laborCostPerHour: true } });
    await prisma.timeEntry.create({
      data: {
        userId,
        laborRate: user.laborCostPerHour,
        jobId: change.jobId,
        clockIn: time,
        clockInChangeId: id,
        reviewReason: joinReasons(
          problem,
          open
            ? `Clocked in offline while still clocked in on "${workTitle(open)}" since ${formatDateTime(open.clockIn)}.`
            : null,
        ),
      },
    });
    return { id, status: "applied" };
  }

  // clock-out
  if (await prisma.timeEntry.findUnique({ where: { clockOutChangeId: id } })) return { id, status: "duplicate" };
  const entry = change.timeEntryId
    ? await prisma.timeEntry.findUnique({ where: { id: change.timeEntryId } })
    : await prisma.timeEntry.findUnique({ where: { clockInChangeId: change.clockInChangeId! } });
  if (!entry || entry.userId !== userId) {
    return { id, status: "rejected", message: "The time entry to clock out of wasn't found." };
  }
  const { time, problem } = changeTime(change.at, now);

  if (entry.clockOut) {
    // Already clocked out (e.g. from another device): keep that time, but
    // record the offline one for the office.
    await prisma.timeEntry.update({
      where: { id: entry.id },
      data: {
        clockOutChangeId: id,
        reviewReason: joinReasons(
          entry.reviewReason,
          `Also clocked out offline at ${formatDateTime(time)}; kept the earlier clock-out.`,
        ),
      },
    });
    return { id, status: "applied" };
  }

  const beforeClockIn = time < entry.clockIn;
  await prisma.timeEntry.update({
    where: { id: entry.id },
    data: {
      clockOut: beforeClockIn ? entry.clockIn : time,
      clockOutChangeId: id,
      reviewReason: joinReasons(
        entry.reviewReason,
        problem,
        beforeClockIn ? `The phone's clock-out time (${formatDateTime(time)}) was before the clock-in.` : null,
      ),
    },
  });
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
