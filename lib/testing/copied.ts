// Which of our records came from Jobber. Kept apart from the rest, so the
// QuickBooks code can ask without loading the copy itself. Server-only.

import { prisma } from "../prisma";

/** Those of `ids` that were copied from Jobber. */
export async function copiedIds(kind: "invoice", ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const links = await prisma.testingLink.findMany({ where: { kind, localId: { in: ids } }, select: { localId: true } });
  return new Set(links.map((l) => l.localId!));
}

/** A copied invoice is already in the real QuickBooks, through Jobber: it's never sent again. */
export const isCopiedInvoice = async (id: string) => (await copiedIds("invoice", [id])).has(id);
