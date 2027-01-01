// After a copy: each customer's payment terms. Jobber doesn't give us those of
// a customer, only of each invoice, so the latest one decides. Server-only.

import { NO_TERMS, sameTerms, termsValue } from "../payment-terms";
import { prisma } from "../prisma";
import { getSetting } from "../settings";

export async function matchTerms(): Promise<void> {
  const standard = await getSetting("billing.invoices");
  const copied = await prisma.testingLink.findMany({ where: { kind: "invoice", removedAt: null, localId: { not: null } }, select: { localId: true } });
  const invoices = await prisma.invoice.findMany({
    where: { id: { in: copied.map((link) => link.localId!) }, status: { not: "void" } },
    orderBy: [{ createdAt: "desc" }, { number: "desc" }],
    select: { termsDays: true, termsEnd: true, customer: { select: { id: true, termsDays: true, termsEnd: true } } },
  });
  const done = new Set<string>();
  for (const { customer, ...terms } of invoices) {
    if (termsValue(terms) === "" || done.has(customer.id)) continue;
    done.add(customer.id);
    const wanted = sameTerms(terms, standard) ? NO_TERMS : terms;
    if (!sameTerms(customer, wanted)) await prisma.customer.update({ where: { id: customer.id }, data: wanted });
  }
}
