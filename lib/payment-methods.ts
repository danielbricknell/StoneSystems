// Which of our payment methods one from QuickBooks is. Pure.

/** `Type` is CREDIT_CARD for Visa, MasterCard, ... */
export type QboMethod = { Id: string; Name: string; Type?: string };

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The one with the same name; for a card brand, like Jobber, just "Credit card"; else "Other". */
export function methodHere(theirs: Omit<QboMethod, "Id"> | undefined, here: string[]): string {
  const same = theirs && here.find((m) => sameName(m, theirs.Name));
  const card = theirs?.Type === "CREDIT_CARD" ? here.find((m) => /\bcredit\b/i.test(m)) : undefined;
  return same ?? card ?? here.find((m) => sameName(m, "Other")) ?? here[0]!;
}
