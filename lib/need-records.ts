// Every change to what the team asks for goes through here (Employee Hub).
// Server-only. Each function returns what to tell the person, or null.

import { randomUUID } from "node:crypto";
import { OPEN_STATUSES, STATUS_LABELS, isOpen, type Status, type Urgency } from "./needs";
import { oneAtATime } from "./one-at-a-time";
import { prisma } from "./prisma";
import { getSetting } from "./settings";
import { SUPPLIES } from "./supply-records";

type Result = string | null;
const GONE = "That request has been deleted.";

/** `id`: made up by the form, so sending the same one twice adds it once (`id` is then null). */
export async function addNeed(
  userId: string,
  input: { what: string; type: string | null; quantity: number | null; urgency: Urgency; notes: string | null },
  id: string = randomUUID(),
): Promise<{ problem: string } | { id: string | null }> {
  const what = input.what.trim();
  if (!what) return { problem: "Enter what you need." };
  if (!input.type || !(await getSetting("hub.needTypes")).includes(input.type)) return { problem: "Choose a type from the list." };
  const data = { ...input, what, requestedById: userId };
  const { count } = await prisma.need.createMany({ data: { ...data, id }, skipDuplicates: true });
  if (count > 0) return { id };
  // Sent again because the answer got lost: it's already there, unless they changed it meanwhile.
  if ((await prisma.need.count({ where: { ...data, id } })) > 0) return { id: null };
  return prisma.need.create({ data, select: { id: true } });
}

/** Takes back your own, as long as nobody has done anything with it. */
export async function cancelNeed(needId: string, userId: string): Promise<Result> {
  const { count } = await prisma.need.deleteMany({ where: { id: needId, requestedById: userId, status: "requested" } });
  if (count > 0) return null;
  const left = await prisma.need.count({ where: { id: needId, requestedById: userId } });
  return left ? "The office has already started on this, so it can't be cancelled here." : null;
}

/** `from`: only when it's still at that status, for a button someone may press on an old page. */
export function setNeedStatus(needId: string, status: Status, userId: string, from?: Status): Promise<Result> {
  return oneAtATime(SUPPLIES, async (tx) => {
    const need = await tx.need.findUnique({ where: { id: needId } });
    if (!need) return GONE;
    if (need.status === status) return null;
    if (from && need.status !== from) return `Someone has already changed this to ${STATUS_LABELS[need.status]}.`;
    if (need.supplyId && isOpen(status) && !isOpen(need.status)) {
      const other = await tx.need.count({ where: { supplyId: need.supplyId, status: { in: [...OPEN_STATUSES] } } });
      if (other > 0) return "This supply has been asked for again since, so use the newer request.";
    }
    const { count } = await tx.need.updateMany({ where: { id: needId }, data: { status, statusById: userId, statusAt: new Date() } });
    return count ? null : GONE;
  });
}

/** An empty reply takes it away again. */
export async function replyToNeed(needId: string, reply: string | null, userId: string): Promise<Result> {
  const { count } = await prisma.need.updateMany({ where: { id: needId }, data: { reply, repliedById: reply ? userId : null } });
  return count ? null : GONE;
}

export async function deleteNeed(needId: string): Promise<void> {
  await prisma.need.deleteMany({ where: { id: needId } });
}

/** How many nobody has acted on yet: the number on the tab and the menu. */
export const countNewNeeds = (): Promise<number> => prisma.need.count({ where: { status: "requested" } });

/** Other people's new ones since this manager last looked. */
export async function unseenNeeds(userId: string) {
  const { needsSeenAt } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { needsSeenAt: true } });
  return prisma.need.findMany({
    where: { status: "requested", requestedById: { not: userId }, ...(needsSeenAt ? { createdAt: { gt: needsSeenAt } } : {}) },
    include: { requestedBy: { select: { fullName: true } }, depot: { select: { name: true } } },
  });
}

/** `upTo` is the newest one shown, so any that came in meanwhile still show next time. */
export async function markNeedsSeen(userId: string, upTo: Date): Promise<void> {
  await prisma.user.updateMany({
    where: { id: userId, OR: [{ needsSeenAt: null }, { needsSeenAt: { lt: upTo } }] },
    data: { needsSeenAt: upTo },
  });
}
