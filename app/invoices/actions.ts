"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { InvoiceStatus, JobStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { numberOrNull, str } from "@/lib/form-data";
import { invoiceBalance } from "@/lib/invoices";
import { lockJobBilling, syncJobBilling } from "@/lib/job-billing";
import { pushInvoice, voidInvoiceInQuickBooks } from "@/lib/qbo-invoices";
import { deletePaymentInQuickBooks } from "@/lib/qbo-payments";
import { lineItemData, newLineItemsData } from "@/lib/line-items";
import { SCHEDULE_LIMITS, progressInvoice, scheduleProblem, type ScheduleInput } from "@/lib/payment-schedule";
import { pricingOf, readPricing } from "@/lib/pricing";
import { BILLING_LIMITS, getSetting } from "@/lib/settings";
import { addCalendarDays, businessDateString, isDateString } from "@/lib/time";
import { toNumber, totalsFor } from "@/lib/totals";

type Tx = Prisma.TransactionClient;

function refreshInvoice(invoiceId: string, jobId: string) {
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");
  revalidatePath("/payments");
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/customers", "layout");
  revalidatePath("/");
}

function refreshJobBilling(jobId: string) {
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/invoices/new");
  revalidatePath("/");
}

// Keeps QuickBooks in step after a change has been saved here. A sent invoice
// is created or updated there; a draft or void one has its QuickBooks copy
// voided. Failures are kept on the invoice (see lib/qbo-invoices.ts).
async function syncToQuickBooks(invoiceId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) return;
  if (invoice.status === "draft" || invoice.status === "void") {
    if (invoice.qboInvoiceId) await voidInvoiceInQuickBooks(invoiceId);
  } else {
    await pushInvoice(invoiceId);
  }
}

// Takes hold of the invoice until the change is saved, so two people (or a
// double click) can't both record the same payment.
async function lockInvoice(tx: Tx, invoiceId: string) {
  await tx.$queryRaw`SELECT 1 FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`;
  return tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { payments: true } });
}

// A paid or void invoice is a record of what happened, so it stays as it is.
async function lockEditable(tx: Tx, invoiceId: string) {
  const invoice = await lockInvoice(tx, invoiceId);
  if (invoice.status === "paid" || invoice.status === "void") {
    throw new Error("A paid or void invoice can't be changed");
  }
  return invoice;
}

const dueDateFor = (issueDate: string | null, termsDays: number | null) =>
  issueDate && termsDays !== null ? addCalendarDays(issueDate, termsDays) : null;

/** What being sent adds: today as the issue date (unless one was chosen) and the due date. */
function sentData(invoice: { issueDate: string | null; termsDays: number | null }) {
  const issueDate = invoice.issueDate ?? businessDateString();
  return { status: InvoiceStatus.sent, issueDate, dueDate: dueDateFor(issueDate, invoice.termsDays) };
}

// Works the total out again after its lines, discount or tax changed. If
// what's already been paid now covers it, it's paid.
async function updateTotal(tx: Tx, invoiceId: string) {
  const invoice = await tx.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { lineItems: true, payments: true },
  });
  const total = totalsFor(invoice.lineItems, invoice).total;
  const paidOff = invoice.payments.length > 0 && invoiceBalance({ ...invoice, total }) <= 0;
  await tx.invoice.update({ where: { id: invoiceId }, data: { total, ...(paidOff ? { status: "paid" } : {}) } });
}

export async function createInvoice(jobId: string) {
  await requirePermission("view_financials");
  const defaults = await getSetting("billing.invoices");

  const invoice = await prisma.$transaction(async (tx) => {
    // Locks the job, so a double click can't make two invoices.
    const { job, state } = await lockJobBilling(tx, jobId);
    if (state.rows.length > 0) return null;
    if (job.invoices[0]) return job.invoices[0];

    const created = await tx.invoice.create({
      data: {
        jobId,
        subject: job.title,
        message: defaults.message || null,
        termsDays: defaults.termsDays,
        ...pricingOf(job),
        total: totalsFor(job.lineItems, job).total,
        lineItems: {
          create: job.lineItems.map((item) => ({
            inventoryItemId: item.inventoryItemId,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
            taxable: item.taxable,
            createdAt: item.createdAt, // keeps them in the same order
          })),
        },
      },
    });
    await tx.job.update({ where: { id: jobId }, data: { status: JobStatus.invoiced } });
    return created;
  });

  // Billed in parts: the next payment on its schedule.
  if (!invoice) return createScheduledInvoice(jobId, null);
  refreshInvoice(invoice.id, jobId);
  redirect(`/invoices/${invoice.id}`);
}

// ---- Payment schedule -----------------------------------------------------------

/** The invoice for one payment of the job's schedule (null = the next one). */
export async function createScheduledInvoice(jobId: string, itemId: string | null) {
  await requirePermission("view_financials");
  const defaults = await getSetting("billing.invoices");

  const result = await prisma.$transaction(async (tx) => {
    const { job, state } = await lockJobBilling(tx, jobId);
    const index = state.rows.findIndex((row) => (itemId ? row.id === itemId : !row.invoice));
    const row = state.rows[index];
    if (!row) return { id: null, error: "schedule" };
    if (row.invoice) return { id: row.invoice.id, error: null }; // a double click
    if (row.total <= 0 || state.remaining <= 0) return { id: null, error: "nothing-left" };

    const pricing = pricingOf(job);
    const { lines, ...discount } = progressInvoice({
      lines: job.lineItems,
      pricing,
      billed: job.invoices,
      target: row.total,
      remaining: state.remaining,
      exact: state.openCount === 1 || job.paymentSchedule[index]!.amount !== null,
    });
    const now = Date.now();
    const created = await tx.invoice.create({
      data: {
        jobId,
        paymentScheduleItemId: row.id,
        subject: `${job.title} - ${index + 1} of ${state.rows.length}`,
        message: defaults.message || null,
        termsDays: defaults.termsDays,
        ...pricing,
        ...discount,
        total: totalsFor(lines, { ...pricing, ...discount }).total,
        // Lines are listed oldest first; a millisecond apart keeps the job's order.
        lineItems: { create: lines.map((line, i) => ({ ...line, createdAt: new Date(now + i) })) },
      },
    });
    await syncJobBilling(tx, jobId);
    return { id: created.id, error: null };
  });

  if (result.id === null) redirect(`/jobs/${jobId}?error=${result.error}#billing`);
  refreshInvoice(result.id, jobId);
  redirect(`/invoices/${result.id}`);
}

/** Saves the payments not invoiced yet. Returns why it can't, or null. */
export async function savePaymentSchedule(jobId: string, input: ScheduleInput): Promise<string | null> {
  await requirePermission("view_financials");
  const splitBy = input.splitBy === "amount" ? ("amount" as const) : ("percent" as const);
  const payments = input.payments.map((payment) => ({
    id: payment.id,
    name: String(payment.name).trim().slice(0, SCHEDULE_LIMITS.nameLength),
    value: Math.round(Number(payment.value) * 100) / 100,
  }));

  const problem = await prisma.$transaction(async (tx) => {
    const { job, total, state } = await lockJobBilling(tx, jobId);
    if (state.rows.length === 0 && job.invoices.length > 0) {
      return "This job already has an invoice. Void or delete it first to bill the job in parts.";
    }
    const open = state.rows.filter((row) => !row.invoice);
    if (payments.some((p) => p.id && !open.some((row) => row.id === p.id))) {
      return "Someone else changed this schedule in the meantime. Reload the page and try again.";
    }
    if (state.rows.length - open.length + payments.length === 0) return "Add at least one payment.";
    const wrong = scheduleProblem({ splitBy, payments }, total, state.billed);
    if (wrong) return wrong;

    for (const row of state.rows.filter((r) => r.invoice)) {
      const amounts = splitBy === "percent" ? { percent: row.percent, amount: null } : { percent: null, amount: row.total };
      await tx.paymentScheduleItem.update({ where: { id: row.id }, data: amounts });
    }
    const kept = payments.flatMap((p) => (p.id ? [p.id] : []));
    await tx.paymentScheduleItem.deleteMany({
      where: { jobId, id: { in: open.map((row) => row.id).filter((id) => !kept.includes(id)) } },
    });
    // New payments go at the end, so the ones already invoiced keep their place.
    let position = Math.max(0, ...job.paymentSchedule.map((item) => item.position));
    for (const payment of payments) {
      const data = {
        name: payment.name,
        percent: splitBy === "percent" ? payment.value : null,
        amount: splitBy === "amount" ? payment.value : null,
      };
      if (payment.id) await tx.paymentScheduleItem.update({ where: { id: payment.id, jobId }, data });
      else await tx.paymentScheduleItem.create({ data: { jobId, position: ++position, ...data } });
    }
    await syncJobBilling(tx, jobId);
    return null;
  });
  if (!problem) refreshJobBilling(jobId);
  return problem;
}

/** Back to one invoice for the whole job; only while nothing is invoiced. */
export async function removePaymentSchedule(jobId: string) {
  await requirePermission("view_financials");
  const removed = await prisma.$transaction(async (tx) => {
    const { state } = await lockJobBilling(tx, jobId);
    if (state.rows.some((row) => row.invoice)) return false;
    await tx.paymentScheduleItem.deleteMany({ where: { jobId } });
    return true;
  });
  refreshJobBilling(jobId);
  if (!removed) redirect(`/jobs/${jobId}?error=schedule-invoiced#billing`);
}

export async function createInvoiceFromForm(formData: FormData) {
  const jobId = str(formData, "jobId");
  if (!jobId) redirect("/invoices/new");
  await createInvoice(jobId);
}

export async function updateInvoice(invoiceId: string, formData: FormData) {
  await requirePermission("view_financials");
  const issueDate = str(formData, "issueDate");
  const termsDays = numberOrNull(formData, "termsDays");
  const { min, max } = BILLING_LIMITS.termsDays;
  if (issueDate && !isDateString(issueDate)) redirect(`/invoices/${invoiceId}/edit?error=1`);
  if (termsDays !== null && (!Number.isInteger(termsDays) || termsDays < min || termsDays > max)) {
    redirect(`/invoices/${invoiceId}/edit?error=1`);
  }

  const jobId = await prisma.$transaction(async (tx) => {
    const invoice = await lockEditable(tx, invoiceId);
    // Once sent it always has an issue date; only a draft's can be left open.
    const issued = issueDate ?? (invoice.status === "draft" ? null : invoice.issueDate);
    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        subject: str(formData, "subject"),
        message: str(formData, "message"),
        issueDate: issued,
        termsDays,
        dueDate: dueDateFor(issued, termsDays),
      },
    });
    return invoice.jobId;
  });
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, jobId);
  redirect(`/invoices/${invoiceId}`);
}

// ---- Status -------------------------------------------------------------------

export async function markInvoiceSent(invoiceId: string) {
  await requirePermission("view_financials");
  const jobId = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.status === "draft") await tx.invoice.update({ where: { id: invoiceId }, data: sentData(invoice) });
    return invoice.jobId;
  });
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, jobId);
}

/** Back to draft: an invoice sent by mistake, or one that was voided. */
export async function markInvoiceDraft(invoiceId: string) {
  await requirePermission("view_financials");
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.payments.length > 0) return { jobId: invoice.jobId, error: "payments" };
    const { state, job } = await lockJobBilling(tx, invoice.jobId);
    if (state.rows.length === 0) {
      if (job.invoices.some((other) => other.id !== invoiceId)) return { jobId: invoice.jobId, error: "other" };
    } else if (invoice.status === "void") {
      // Its payment may have been invoiced again, removed, or billed on the others since.
      const row = state.rows.find((r) => r.id === invoice.paymentScheduleItemId);
      if (!row || row.invoice) return { jobId: invoice.jobId, error: "slot" };
      if (toNumber(invoice.total) > state.remaining) return { jobId: invoice.jobId, error: "overbilled" };
    }
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "draft", issueDate: null, dueDate: null } });
    if (state.rows.length > 0) await syncJobBilling(tx, invoice.jobId);
    else await tx.job.update({ where: { id: invoice.jobId }, data: { status: JobStatus.invoiced } });
    return { jobId: invoice.jobId, error: null };
  });
  if (!result.error) await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, result.jobId);
  if (result.error) redirect(`/invoices/${invoiceId}?error=${result.error}`);
}

export async function voidInvoice(invoiceId: string) {
  await requirePermission("view_financials");
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.payments.length > 0) return { jobId: invoice.jobId, error: "payments" };
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "void" } });
    await syncJobBilling(tx, invoice.jobId);
    return { jobId: invoice.jobId, error: null };
  });
  if (!result.error) await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, result.jobId);
  if (result.error) redirect(`/invoices/${invoiceId}?error=${result.error}`);
}

// Only a draft: once it's been sent, it's voided instead, so it stays on record.
export async function deleteInvoice(invoiceId: string) {
  await requirePermission("view_financials");
  const jobId = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.status !== "draft" || invoice.payments.length > 0) throw new Error("Only a draft can be deleted");
    // Its QuickBooks copy couldn't be voided yet; deleting would leave it there unseen.
    if (invoice.qboInvoiceId) return null;
    await tx.invoiceLineItem.deleteMany({ where: { invoiceId } });
    await tx.invoice.delete({ where: { id: invoiceId } });
    await syncJobBilling(tx, invoice.jobId);
    return invoice.jobId;
  });
  if (!jobId) redirect(`/invoices/${invoiceId}?error=inqbo`);
  refreshInvoice(invoiceId, jobId);
  redirect("/invoices");
}

/** Tries again whatever QuickBooks refused last time (Retry on the invoice). */
export async function retryQuickBooks(invoiceId: string) {
  await requirePermission("view_financials");
  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, invoice.jobId);
}

// ---- Lines, discount and tax ----------------------------------------------------

async function changeInvoice(invoiceId: string, change: (tx: Tx) => Promise<unknown>) {
  await requirePermission("view_financials");
  const jobId = await prisma.$transaction(async (tx) => {
    const invoice = await lockEditable(tx, invoiceId);
    await change(tx);
    await updateTotal(tx, invoiceId);
    return invoice.jobId;
  });
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, jobId);
}

export async function addInvoiceLineItem(invoiceId: string, formData: FormData) {
  // Invoices don't keep a unit cost.
  const lines = (await newLineItemsData(formData)).map(({ unitCost: _cost, ...line }) => ({ invoiceId, ...line }));
  await changeInvoice(invoiceId, (tx) => tx.invoiceLineItem.createMany({ data: lines }));
}

export async function updateInvoiceLineItem(invoiceId: string, itemId: string, formData: FormData) {
  const data = lineItemData(formData);
  await changeInvoice(invoiceId, (tx) => tx.invoiceLineItem.update({ where: { id: itemId, invoiceId }, data }));
}

export async function deleteInvoiceLineItem(invoiceId: string, itemId: string) {
  await changeInvoice(invoiceId, (tx) => tx.invoiceLineItem.delete({ where: { id: itemId, invoiceId } }));
}

export async function updateInvoicePricing(invoiceId: string, formData: FormData) {
  const data = await readPricing(formData);
  await changeInvoice(invoiceId, (tx) => tx.invoice.update({ where: { id: invoiceId }, data }));
}

// ---- Payments -------------------------------------------------------------------

export async function recordPayment(invoiceId: string, formData: FormData) {
  const session = await requirePermission("view_financials");
  const amount = Math.round((numberOrNull(formData, "amount") ?? 0) * 100) / 100;
  const method = str(formData, "method");
  const paidOn = str(formData, "paidOn");
  const back = (error: string): never => redirect(`/invoices/${invoiceId}?pay=1&error=${error}#payments`);
  if (amount <= 0 || !method || !isDateString(paidOn)) return back("payment");
  if (paidOn > businessDateString()) return back("future");
  if (!(await getSetting("billing.paymentMethods")).includes(method)) return back("payment");

  const result = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    const balance = invoiceBalance(invoice);
    if (invoice.status === "void" || amount > balance) return { jobId: invoice.jobId, error: "toomuch" };
    await tx.payment.create({
      data: {
        invoiceId,
        amount,
        method,
        paidOn,
        reference: str(formData, "reference"),
        notes: str(formData, "notes"),
        recordedBy: session.userId,
      },
    });
    const sent = invoice.status === "draft" ? sentData(invoice) : {};
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { ...sent, ...(amount === balance ? { status: InvoiceStatus.paid } : {}) },
    });
    return { jobId: invoice.jobId, error: null };
  });
  if (result.error) back(result.error);
  // A payment on a draft sends it, so QuickBooks gets it like any sent invoice.
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, result.jobId);
  redirect(`/invoices/${invoiceId}`);
}

/**
 * For a payment entered by mistake; the invoice is owed again. A payment
 * recorded here is deleted in QuickBooks first; one that came from
 * QuickBooks is removed there (it may cover other invoices too).
 */
export async function deletePayment(invoiceId: string, paymentId: string) {
  await requirePermission("view_financials");
  const payment = await prisma.payment.findUnique({ where: { id: paymentId, invoiceId } });
  if (!payment) return;
  if (!payment.recordedBy) redirect(`/invoices/${invoiceId}?error=fromqbo#payments`);
  try {
    await deletePaymentInQuickBooks(paymentId);
  } catch (err) {
    console.error("Couldn't delete the payment in QuickBooks:", err);
    redirect(`/invoices/${invoiceId}?error=qbopayment#payments`);
  }
  const jobId = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    await tx.payment.delete({ where: { id: paymentId, invoiceId } });
    // Still paid when the others cover it, e.g. it was recorded twice.
    const payments = invoice.payments.filter((p) => p.id !== paymentId);
    if (invoice.status === "paid" && (payments.length === 0 || invoiceBalance({ ...invoice, payments }) > 0)) {
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: InvoiceStatus.sent } });
    }
    return invoice.jobId;
  });
  refreshInvoice(invoiceId, jobId);
}
