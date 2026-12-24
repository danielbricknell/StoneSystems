// Starting and stopping timers. Server-only.
//
// As in Jobber, a person has one timer at a time: starting one stops the one
// that's running. A timer started while on General time remembers that, and
// General starts again when it's stopped, until they clock out.

import type { Prisma } from "@prisma/client";
import { businessDateString, formatDateTime } from "./time";
import { GENERAL, isGeneral, workTitle } from "./time-work";

type Tx = Prisma.TransactionClient;
export type Work = { jobId: string | null; category: string | null };

// Phones' clocks can be a little off (technical constant, not a setting).
export const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

export function joinReasons(...reasons: (string | null | undefined)[]) {
  const list = reasons.filter(Boolean);
  return list.length ? list.join(" ") : null;
}

/** Makes timer changes for one person wait for each other, so a double tap
 *  or two devices can't start two timers. Call first in the transaction. */
export async function lockTimers(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
}

export function openTimers(tx: Tx, userId: string) {
  return tx.timeEntry.findMany({
    where: { userId, clockOut: null },
    orderBy: { clockIn: "desc" },
    include: { job: { select: { title: true } } },
  });
}

export async function createTimer(
  tx: Tx,
  userId: string,
  work: Work,
  clockIn: Date,
  extra: { resumeGeneral?: boolean; clockInChangeId?: string; reviewReason?: string | null } = {},
) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { laborCostPerHour: true } });
  return tx.timeEntry.create({
    data: { userId, ...work, billable: work.jobId !== null, laborRate: user.laborCostPerHour, clockIn, ...extra },
  });
}

/** Starts a timer at `at`, stopping whatever was running at that moment. */
export async function switchTimer(
  tx: Tx,
  userId: string,
  work: Work,
  at: Date,
  extra: { clockInChangeId?: string; reviewReason?: string | null } = {},
) {
  const open = await openTimers(tx, userId);
  // A change sent late from a phone can be from before the running timer
  // started: that one is left alone and the office is asked to check.
  const startedLater = (e: { clockIn: Date }) => e.clockIn.getTime() - at.getTime() > CLOCK_TOLERANCE_MS;
  const later = open.filter(startedLater);
  const running = open.filter((e) => !startedLater(e));

  const start = new Date(Math.max(at.getTime(), ...running.map((e) => e.clockIn.getTime())));
  for (const entry of running) {
    // Left on from an earlier day: probably forgotten, so don't let the
    // switch quietly turn it into a long entry.
    const forgotten = businessDateString(entry.clockIn) !== businessDateString(start);
    await tx.timeEntry.update({
      where: { id: entry.id },
      data: {
        clockOut: start,
        reviewReason: joinReasons(
          entry.reviewReason,
          forgotten ? `Left running since ${formatDateTime(entry.clockIn)}, until the next timer was started.` : null,
        ),
      },
    });
  }
  return createTimer(tx, userId, work, start, {
    ...extra,
    resumeGeneral: !isGeneral(work) && running.some((e) => isGeneral(e) || e.resumeGeneral),
    reviewReason: joinReasons(
      extra.reviewReason,
      ...later.map((e) => `Clocked in offline before "${workTitle(e)}" was started at ${formatDateTime(e.clockIn)}.`),
    ),
  });
}

export const GENERAL_WORK: Work = { jobId: null, category: GENERAL };
