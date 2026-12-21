"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { InvoiceStatus, JobStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { numberOrNull, str } from "@/lib/form-data";
import { invoiceBalance } from "@/lib/invoices";
import { pushInvoice, voidInvoiceInQuickBooks } from "@/lib/qbo-invoices";
import { deletePaymentInQuickBooks } from "@/lib/qbo-payments";
import { lineItemData, newLineItemsData } from "@/lib/line-items";
import { pricingOf, readPricing } from "@/lib/pricing";
import { BILLING_LIMITS, getSetting } from "@/lib/settings";
import { addCalendarDays, businessDateString, isDateString } from "@/lib/time";
import { totalsFor } from "@/lib/totals";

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
    await tx.$queryRaw`SELECT 1 FROM jobs WHERE id = ${jobId}::uuid FOR UPDATE`;
    const job = await tx.job.findUniqueOrThrow({
      where: { id: jobId },
      include: { lineItems: { orderBy: { createdAt: "asc" } }, invoices: { where: { status: { not: "void" } } } },
    });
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

  refreshInvoice(invoice.id, jobId);
  redirect(`/invoices/${invoice.id}`);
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
    const other = await tx.invoice.findFirst({
      where: { jobId: invoice.jobId, id: { not: invoiceId }, status: { not: "void" } },
    });
    if (other) return { jobId: invoice.jobId, error: "other" };
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "draft", issueDate: null, dueDate: null } });
    await tx.job.update({ where: { id: invoice.jobId }, data: { status: JobStatus.invoiced } });
    return { jobId: invoice.jobId, error: null };
  });
  if (!result.error) await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, result.jobId);
  if (result.error) redirect(`/invoices/${invoiceId}?error=${result.error}`);
}

// The job needs invoicing again once its invoice is void or deleted.
async function releaseJob(tx: Tx, jobId: string) {
  await tx.job.updateMany({ where: { id: jobId, status: "invoiced" }, data: { status: JobStatus.completed } });
}

export async function voidInvoice(invoiceId: string) {
  await requirePermission("view_financials");
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.payments.length > 0) return { jobId: invoice.jobId, error: "payments" };
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "void" } });
    await releaseJob(tx, invoice.jobId);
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
    await releaseJob(tx, invoice.jobId);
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
    if (invoice.status === "paid") {
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: InvoiceStatus.sent } });
    }
    return invoice.jobId;
  });
  refreshInvoice(invoiceId, jobId);
}
