// Payments both ways with QuickBooks. Server-only.
//
// - A payment recorded here is created in QuickBooks against the invoice's
//   QuickBooks copy. If the invoice isn't in QuickBooks yet, it waits and is
//   sent with the invoice (pushPendingPayments).
// - Payments made or recorded in QuickBooks come back through QuickBooks'
//   change feed: from the webhook within seconds, the daily cron, or "Sync
//   payments now". One QuickBooks payment can cover several invoices; each
//   of ours gets its own row. Invoices we don't have (e.g. from Jobber) are
//   ignored.
// - Our own pushes carry PUSH_MEMO + the row's id, so a webhook that arrives
//   before the push is saved matches that row instead of adding another.

import { prisma } from "./prisma";
import { getConnection, qboFetch } from "./qbo";
import { getSetting } from "./settings";
import { invoiceBalance } from "./invoices";
import { businessDateString } from "./time";
import { isCopiedInvoice } from "./testing/copied"; // TESTING

const PUSH_MEMO = "Stone Systems payment ";
const STATUS_KEY = "status.qbo.paymentSync";
// QuickBooks' change feed only goes back 30 days.
const FEED_DAYS = 30;
// Re-read a few minutes before the last check, so nothing slips between two.
const OVERLAP_MS = 5 * 60 * 1000;

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 500);

export type QboPayment = {
  Id: string;
  SyncToken?: string;
  status?: string; // "Deleted" in the change feed
  TxnDate?: string;
  PaymentRefNum?: string;
  PrivateNote?: string;
  PaymentMethodRef?: { value?: string; name?: string };
  Line?: { Amount?: number; LinkedTxn?: { TxnId?: string; TxnType?: string }[] }[];
};

// ---- Payment methods ------------------------------------------------------------

type QboMethod = { Id: string; Name: string };

async function quickBooksMethods(): Promise<QboMethod[]> {
  const data = await qboFetch<{ QueryResponse?: { PaymentMethod?: QboMethod[] } }>(
    `/query?query=${encodeURIComponent("SELECT * FROM PaymentMethod")}`,
  );
  return data.QueryResponse?.PaymentMethod ?? [];
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---- Invoice status ----------------------------------------------------------------

/** Paid once payments cover it; back to Sent if they no longer do. */
export async function settleInvoice(invoiceId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId }, include: { payments: true } });
  if (!invoice || invoice.status === "void" || invoice.status === "draft") return;
  const covered = invoice.payments.length > 0 && invoiceBalance(invoice) <= 0;
  if (covered && invoice.status !== "paid") {
    await prisma.invoice.update({ where: { id: invoiceId }, data: { status: "paid" } });
  } else if (!covered && invoice.status === "paid") {
    await prisma.invoice.update({ where: { id: invoiceId }, data: { status: "sent" } });
  }
}

// ---- Push --------------------------------------------------------------------------

export type PaymentPushResult = "pushed" | "waiting" | "off" | "failed";

/** Creates a payment recorded here in QuickBooks. Never throws; a failure is kept on the row. */
export async function pushPayment(paymentId: string): Promise<PaymentPushResult> {
  if (!(await getSetting("qbo.invoices")).enabled) return "off";
  const connection = await getConnection();
  if (!connection) return "off";
  const payment = await prisma.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: { invoice: { include: { customer: true } } },
  });
  if (payment.qboPaymentId && payment.qboRealmId === connection.realmId) return "pushed";
  const { invoice } = payment;
  if (await isCopiedInvoice(invoice.id)) return "off"; // TESTING
  if (!invoice.qboInvoiceId || invoice.qboRealmId !== connection.realmId || !invoice.customer.qboId) {
    return "waiting"; // goes with the invoice
  }
  try {
    const method = (await quickBooksMethods()).find((m) => sameName(m.Name, payment.method));
    const amount = payment.amount.toNumber();
    const created = await qboFetch<{ Payment: QboPayment }>("/payment", {
      method: "POST",
      body: {
        CustomerRef: { value: invoice.customer.qboId },
        TotalAmt: amount,
        TxnDate: payment.paidOn,
        ...(payment.reference ? { PaymentRefNum: payment.reference.slice(0, 21) } : {}),
        ...(method ? { PaymentMethodRef: { value: method.Id } } : {}),
        PrivateNote: `${PUSH_MEMO}${payment.id}${payment.notes ? ` — ${payment.notes}` : ""}`.slice(0, 4000),
        Line: [{ Amount: amount, LinkedTxn: [{ TxnId: invoice.qboInvoiceId, TxnType: "Invoice" }] }],
      },
    });
    await prisma.payment.update({
      where: { id: paymentId },
      data: { qboPaymentId: created.Payment.Id, qboRealmId: connection.realmId, qboSyncError: null },
    });
    return "pushed";
  } catch (err) {
    console.error(`QuickBooks push of payment ${paymentId} failed:`, err);
    await prisma.payment.update({ where: { id: paymentId }, data: { qboSyncError: errorText(err) } });
    return "failed";
  }
}

/** Sends this invoice's payments that haven't reached QuickBooks yet. */
export async function pushPendingPayments(invoiceId: string) {
  const payments = await prisma.payment.findMany({
    where: { invoiceId, qboPaymentId: null, recordedBy: { not: null } },
    orderBy: { createdAt: "asc" },
  });
  for (const payment of payments) await pushPayment(payment.id);
}

/**
 * Deletes a payment recorded here from QuickBooks, before it's deleted here.
 * Throws with the reason, so the payment isn't deleted here either.
 */
export async function deletePaymentInQuickBooks(paymentId: string) {
  const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (!payment.qboPaymentId) return;
  const connection = await getConnection();
  if (!connection || payment.qboRealmId !== connection.realmId) return; // not in the connected company
  const current = await qboFetch<{ Payment: QboPayment }>(`/payment/${payment.qboPaymentId}`);
  await qboFetch("/payment?operation=delete", {
    method: "POST",
    body: { Id: payment.qboPaymentId, SyncToken: current.Payment.SyncToken },
  });
}

// ---- Pull --------------------------------------------------------------------------

export type PaymentSyncSummary = {
  at: string; // ISO time the check started
  ok: boolean;
  added: number;
  updated: number;
  removed: number;
  message?: string;
};

export async function getPaymentSyncSummary(): Promise<PaymentSyncSummary | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: STATUS_KEY } });
  return (row?.value as PaymentSyncSummary | undefined) ?? null;
}

async function saveSummary(summary: PaymentSyncSummary) {
  const value = summary as unknown as object;
  await prisma.appSetting.upsert({
    where: { key: STATUS_KEY },
    create: { key: STATUS_KEY, value },
    update: { value },
  });
}

async function changedPayments(since: Date): Promise<QboPayment[]> {
  const data = await qboFetch<{ CDCResponse?: { QueryResponse?: { Payment?: QboPayment[] }[] }[] }>(
    `/cdc?entities=Payment&changedSince=${encodeURIComponent(since.toISOString())}`,
  );
  return (data.CDCResponse ?? []).flatMap((r) => r.QueryResponse ?? []).flatMap((q) => q.Payment ?? []);
}

type Applied = { added: number; updated: number; removed: number; touched: Set<string> };

/** Brings one QuickBooks payment here as it is now. `invoiceFor`: our invoice for one of QuickBooks'. */
export async function applyQuickBooksPayment(
  qbo: QboPayment,
  { realmId, methodsHere, methodNames, invoiceFor }: { realmId: string; methodsHere: string[]; methodNames: Map<string, string>; invoiceFor: (qboInvoiceId: string) => Promise<string | null> },
): Promise<Applied> {
  const result: Applied = { added: 0, updated: 0, removed: 0, touched: new Set() };
  const existing = await prisma.payment.findMany({ where: { qboRealmId: realmId, qboPaymentId: qbo.Id } });

  if (qbo.status === "Deleted") {
    for (const row of existing) {
      await prisma.payment.delete({ where: { id: row.id } });
      result.touched.add(row.invoiceId);
      result.removed++;
    }
    return result;
  }

  // Our invoices this payment is applied to, and how much to each.
  const applied = new Map<string, number>();
  for (const line of qbo.Line ?? []) {
    for (const link of line.LinkedTxn ?? []) {
      if (link.TxnType !== "Invoice" || !link.TxnId) continue;
      const invoiceId = await invoiceFor(link.TxnId);
      if (invoiceId) applied.set(invoiceId, (applied.get(invoiceId) ?? 0) + (line.Amount ?? 0));
    }
  }

  const methodName = qbo.PaymentMethodRef?.name ?? methodNames.get(qbo.PaymentMethodRef?.value ?? "") ?? "";
  const method = methodsHere.find((m) => methodName && sameName(m, methodName)) ?? (methodsHere.includes("Other") ? "Other" : methodsHere[0]);
  const pushedId = qbo.PrivateNote?.startsWith(PUSH_MEMO) ? qbo.PrivateNote.slice(PUSH_MEMO.length, PUSH_MEMO.length + 36) : null;

  for (const [invoiceId, amount] of applied) {
    const fields = {
      amount: Math.round(amount * 100) / 100,
      paidOn: qbo.TxnDate ?? businessDateString(),
      reference: qbo.PaymentRefNum || null,
    };
    let row = existing.find((r) => r.invoiceId === invoiceId);
    // Our own push, seen before its QuickBooks id was saved.
    if (!row && pushedId) {
      row = (await prisma.payment.findFirst({ where: { id: pushedId, invoiceId } })) ?? undefined;
    }
    if (row) {
      const changed =
        row.amount.toNumber() !== fields.amount || row.paidOn !== fields.paidOn || row.qboPaymentId !== qbo.Id;
      // Keep what was typed here (method, notes) for our own payments.
      await prisma.payment.update({
        where: { id: row.id },
        data: {
          ...fields,
          reference: row.recordedBy ? row.reference : fields.reference,
          ...(row.recordedBy ? {} : { method }),
          qboPaymentId: qbo.Id,
          qboRealmId: realmId,
          qboSyncError: null,
        },
      });
      if (changed) result.updated++;
    } else {
      await prisma.payment.create({
        data: { invoiceId, method, ...fields, qboPaymentId: qbo.Id, qboRealmId: realmId, recordedBy: null },
      });
      result.added++;
    }
    result.touched.add(invoiceId);
  }

  // Taken off an invoice in QuickBooks.
  for (const row of existing.filter((r) => !applied.has(r.invoiceId))) {
    await prisma.payment.delete({ where: { id: row.id } });
    result.touched.add(row.invoiceId);
    result.removed++;
  }
  return result;
}

/**
 * Brings payments made or changed in QuickBooks since the last check into
 * the app. Safe to run at any time and more than once.
 */
export async function syncPaymentsFromQuickBooks(): Promise<PaymentSyncSummary> {
  const started = new Date();
  const summary: PaymentSyncSummary = { at: started.toISOString(), ok: true, added: 0, updated: 0, removed: 0 };
  const connection = await getConnection();
  if (!connection) return { ...summary, ok: false, message: "QuickBooks isn't connected." };
  const { realmId } = connection;

  const last = await getPaymentSyncSummary();
  const floor = started.getTime() - FEED_DAYS * 24 * 60 * 60 * 1000 + 60_000;
  const since = new Date(Math.max(floor, last?.ok ? new Date(last.at).getTime() - OVERLAP_MS : floor));

  try {
    const changes = await changedPayments(since);
    const methodsHere = await getSetting("billing.paymentMethods");
    const touched = new Set<string>();

    // Payments only carry the number of their method.
    const methodNames = changes.some((c) => c.PaymentMethodRef?.value) ? new Map((await quickBooksMethods()).map((m) => [m.Id, m.Name])) : new Map<string, string>();
    const invoiceFor = async (qboInvoiceId: string) =>
      (await prisma.invoice.findFirst({ where: { qboRealmId: realmId, qboInvoiceId }, select: { id: true } }))?.id ?? null;

    for (const qbo of changes) {
      const result = await applyQuickBooksPayment(qbo, { realmId, methodsHere, methodNames, invoiceFor });
      summary.added += result.added;
      summary.updated += result.updated;
      summary.removed += result.removed;
      for (const id of result.touched) touched.add(id);
    }

    for (const invoiceId of touched) await settleInvoice(invoiceId);
  } catch (err) {
    console.error("QuickBooks payment sync failed:", err);
    summary.ok = false;
    summary.message = errorText(err);
  }
  await saveSummary(summary);
  return summary;
}
