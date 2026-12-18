// The next quote, job and invoice numbers. The database hands them out
// itself; here they're only looked at and moved forward (for example to carry
// on from Jobber's). Server-only.

import { prisma } from "./prisma";

export const NUMBERED = ["quotes", "jobs", "invoices"] as const;
export type Numbered = (typeof NUMBERED)[number];

const MAX_NUMBER = 1_000_000_000;

// The names below are fixed, never typed in by anyone, so building the SQL
// from them is safe.
export async function nextNumber(kind: Numbered): Promise<number> {
  const [row] = await prisma.$queryRawUnsafe<{ next: bigint }[]>(
    `SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END AS next FROM "${kind}_number_seq"`,
  );
  return Number(row!.next);
}

/** Moves the next number on. False when it isn't above every number already used. */
export async function setNextNumber(kind: Numbered, next: number): Promise<boolean> {
  if (!Number.isInteger(next) || next < 1 || next > MAX_NUMBER) return false;
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRawUnsafe<{ max: number | null }[]>(`SELECT max("number") AS max FROM "${kind}"`);
    if (next <= (row!.max ?? 0)) return false;
    await tx.$executeRawUnsafe(`SELECT setval('"${kind}_number_seq"', $1::bigint, false)`, next);
    return true;
  });
}
