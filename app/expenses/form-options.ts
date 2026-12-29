import { prisma } from "@/lib/prisma";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";

/** The jobs, people and vendors to choose from. Field crew can only be paid back themselves. */
export async function expenseFormOptions(userId: string, seesAll: boolean, current?: { jobId: string | null; reimburseToId: string | null; vendorId: string | null }) {
  const [jobs, people, vendors] = await Promise.all([
    prisma.job.findMany({
      where: { OR: [{ status: { not: "closed" } }, ...(current?.jobId ? [{ id: current.jobId }] : [])] },
      orderBy: [{ customer: { name: "asc" } }, { title: "asc" }],
      select: { id: true, number: true, title: true, customer: { select: { name: true } } },
    }),
    prisma.user.findMany({
      where: {
        email: { not: SYSTEM_USER_EMAIL },
        OR: [
          seesAll ? { active: true } : { id: userId },
          ...(current?.reimburseToId ? [{ id: current.reimburseToId }] : []),
        ],
      },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
    prisma.vendor.findMany({
      where: { OR: [{ active: true }, ...(current?.vendorId ? [{ id: current.vendorId }] : [])] },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  return { jobs, people, vendors };
}
