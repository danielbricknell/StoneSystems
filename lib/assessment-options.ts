// The assessments offered beside jobs when time is logged. Server-only.

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { requestTitle } from "./time-work";

export type AssessmentOption = { id: string; title: string; customer: string };

/**
 * To start a timer: those still to be done (as in Jobber, a completed one is
 * reopened first). To write time down afterwards: also done and converted ones.
 * `entryRequestId` is what an entry already has, which is always offered.
 */
export async function assessmentOptions(purpose: "clock-in" | "entry", entryRequestId: string | null = null): Promise<AssessmentOption[]> {
  const offered: Prisma.ServiceRequestWhereInput =
    purpose === "clock-in"
      ? { status: "new", assessment: { completedAt: null } }
      : { status: { not: "archived" }, assessment: { isNot: null } };
  const requests = await prisma.serviceRequest.findMany({
    where: { OR: [offered, ...(entryRequestId ? [{ id: entryRequestId }] : [])] },
    orderBy: { receivedAt: "desc" },
    select: { id: true, title: true, customerName: true, matchedCustomer: { select: { name: true } } },
  });
  return requests.map((request) => ({
    id: request.id,
    title: requestTitle(request),
    customer: request.matchedCustomer?.name ?? request.customerName ?? "No name",
  }));
}
