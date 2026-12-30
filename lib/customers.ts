import type { Prisma } from "@prisma/client";

/** Who can be chosen on a form: everyone not archived. */
export const canBeChosen = (): Prisma.CustomerWhereInput => ({ archivedAt: null });
