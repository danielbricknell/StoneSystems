// Matches what was copied from Jobber with the real QuickBooks, and brings in
// payments that are in QuickBooks but not in Jobber yet, with the app's own
// code for that. Nothing is written to QuickBooks or Jobber. Server-only.

import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { applyQuickBooksPayment, settleInvoice } from "../qbo-payments";
import { getSetting } from "../settings";
import { addCalendarMonths } from "../time";
import { matchByNumber, paymentsToBring } from "./compare";
import type { JobberInvoice } from "./map";
import { realInvoices, realPaymentMethods, realPayments, realQuickBooks } from "./quickbooks";

/** The kind of link that holds an invoice as it is in the real QuickBooks. */
export const REAL_INVOICE = "qbo-invoice";
/** Still open in Jobber: only then can QuickBooks know of a payment that it doesn't. */
const OPEN_IN_JOBBER = ["awaiting_payment", "sent_not_due", "past_due"];

/** Returns whether QuickBooks was read. */
export async function readRealQuickBooks(runId: string): Promise<boolean> {
  const connection = await realQuickBooks();
  if (!connection) return false;
  const { realmId } = connection;
  const links = await prisma.testingLink.findMany({ where: { kind: "invoice", localId: { not: null }, removedAt: null } });
  const jobber = new Map(links.map((l) => [l.localId!, l.data as unknown as JobberInvoice]));
  const invoices = await prisma.invoice.findMany({ where: { id: { in: [...jobber.keys()] } }, include: { payments: true } });
  const dates = invoices.flatMap((i) => i.issueDate ?? []).sort();
  if (!dates[0]) return false;

  // From a month before our first, should the dates differ.
  const from = addCalendarMonths(dates[0], -1);
  const theirs = await realInvoices(from);
  const payments = await realPayments(from);
  const methods = await realPaymentMethods();
  const matched = matchByNumber(invoices, theirs);

  await prisma.$transaction([
    prisma.testingLink.deleteMany({ where: { kind: REAL_INVOICE } }),
    prisma.testingLink.createMany({
      data: [...matched].map(([localId, data]) => ({ kind: REAL_INVOICE, externalId: data.Id, localId, data: data as unknown as Prisma.InputJsonValue, seenRunId: runId })),
    }),
  ]);

  // Which payment was used for which QuickBooks invoice.
  const applied = new Map<string, { id: string; amount: number }[]>();
  for (const payment of payments) {
    for (const line of payment.Line ?? []) {
      for (const link of line.LinkedTxn ?? []) {
        if (link.TxnType !== "Invoice" || !link.TxnId) continue;
        const list = applied.get(link.TxnId) ?? [];
        const same = list.find((p) => p.id === payment.Id);
        if (same) same.amount += line.Amount ?? 0;
        else list.push({ id: payment.Id, amount: line.Amount ?? 0 });
        applied.set(link.TxnId, list);
      }
    }
  }
  const bring = new Map<string, Map<string, string>>(); // payment -> QuickBooks invoice -> ours
  for (const invoice of invoices) {
    const real = matched.get(invoice.id);
    if (!real || invoice.status === "void" || invoice.status === "draft" || !OPEN_IN_JOBBER.includes(jobber.get(invoice.id)!.invoiceStatus)) continue;
    // Another amount could be another invoice with the same number.
    if (Math.round(real.TotalAmt * 100) !== Math.round(Number(invoice.total ?? 0) * 100)) continue;
    const have = invoice.payments.filter((p) => p.qboRealmId !== realmId).map((p) => p.amount.toNumber());
    for (const id of paymentsToBring(have, applied.get(real.Id) ?? [])) bring.set(id, (bring.get(id) ?? new Map()).set(real.Id, invoice.id));
  }

  // Those to bring in, and those brought in before: they may have changed, or be in Jobber by now.
  const before = await prisma.payment.findMany({ where: { qboRealmId: realmId, recordedBy: null }, select: { qboPaymentId: true } });
  const byId = new Map(payments.map((p) => [p.Id, p]));
  const here = await getSetting("billing.paymentMethods");
  const touched = new Set<string>();
  for (const id of new Set([...bring.keys(), ...before.flatMap((p) => p.qboPaymentId ?? [])])) {
    const result = await applyQuickBooksPayment(byId.get(id) ?? { Id: id, status: "Deleted" }, {
      realmId, methodsHere: here, methodNames: methods, invoiceFor: async (txnId) => bring.get(id)?.get(txnId) ?? null,
    });
    for (const invoiceId of result.touched) touched.add(invoiceId);
  }
  for (const invoiceId of touched) await settleInvoice(invoiceId);
  return true;
}
