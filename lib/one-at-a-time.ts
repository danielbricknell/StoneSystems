import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/** Runs a change while no other change under the same name is running. Server-only. */
export function oneAtATime<T>(name: string, change: (tx: Prisma.TransactionClient) => Promise<T>, options?: { timeout: number; maxWait: number }): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${name}))`;
    return change(tx);
  }, options);
}
