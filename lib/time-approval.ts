// Time that's waiting to be approved. Server-only.

import { prisma } from "./prisma";
import { businessDateString, startOfBusinessDay } from "./time";

/** Finished time nobody has approved yet. */
export const TO_APPROVE = { approvalStatus: "pending" as const, clockOut: { not: null } };

/** An entry the office has to look at by itself. Approving it settles it; the
 *  reason stays on the entry as a record. */
export function needsReview(entry: { reviewReason: string | null; approvalStatus: string }): boolean {
  return entry.reviewReason !== null && entry.approvalStatus !== "approved";
}

/**
 * How many people have time to approve from before today, and the Eastern day
 * of the oldest. Today is left out so people aren't chased while the working
 * day is still going.
 */
export async function waitingForApproval(): Promise<{ people: number; from: string | null }> {
  const groups = await prisma.timeEntry.groupBy({
    by: ["userId"],
    where: { ...TO_APPROVE, clockIn: { lt: startOfBusinessDay(businessDateString()) } },
    _min: { clockIn: true },
  });
  const oldest = groups.reduce<Date | null>((min, g) => {
    const first = g._min.clockIn;
    return first && (!min || first < min) ? first : min;
  }, null);
  return { people: groups.length, from: oldest && businessDateString(oldest) };
}
