"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { InvoiceStatus, JobStatus, Prisma } from "@prisma/client";
import { dueDateFor, sameTerms, termsFor, termsFrom, type Terms } from "@/lib/payment-terms";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { numberOrNull, str } from "@/lib/form-data";
import { combineJobs, invoiceBalance } from "@/lib/invoices";
import { billedAsRecurring, lockJobBilling, planReminders, remindersSettledBy, syncJobBilling } from "@/lib/job-billing";
import { pushInvoice, voidInvoiceInQuickBooks } from "@/lib/qbo-invoices";
import { deletePaymentInQuickBooks } from "@/lib/qbo-payments";
import { lineItemData, newLineItemsData } from "@/lib/line-items";
import { SCHEDULE_LIMITS, progressInvoice, scheduleProblem, type ScheduleInput } from "@/lib/payment-schedule";
import { pricingOf, readPricing, taxFor } from "@/lib/pricing";
import { perVisit, reminderIsOpen, storedBilling, visitIsBilled, visitsToBill } from "@/lib/recurring-billing";
import { getSetting } from "@/lib/settings";
import { businessDateString, isDateString } from "@/lib/time";
import { toNumber, totalsFor } from "@/lib/totals";

type Tx = Prisma.TransactionClient;

function refreshInvoice(invoiceId: string, jobIds: string[]) {
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");
  revalidatePath("/payments");
  for (const jobId of jobIds) revalidatePath(`/jobs/${jobId}`);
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
  const { jobs, ...invoice } = await tx.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    // Always in the same order, so two people locking the same jobs don't wait for each other.
    include: { payments: true, jobs: { select: { id: true }, orderBy: { id: "asc" } } },
  });
  return { ...invoice, jobIds: jobs.map((job) => job.id) };
}

// A closed invoice is a record of what happened, so it stays as it is.
async function lockEditable(tx: Tx, invoiceId: string) {
  const invoice = await lockInvoice(tx, invoiceId);
  if (["paid", "bad_debt", "void"].includes(invoice.status)) {
    throw new Error("A closed invoice can't be changed");
  }
  return invoice;
}

/** What a new invoice for this customer starts with. */
async function startTerms(db: Tx | typeof prisma, customerId: string, standard: Terms) {
  return termsFor(await db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { termsDays: true, termsEnd: true } }), standard);
}

/** What being sent adds: today as the issue date (unless one was chosen) and the due date. */
function sentData(invoice: Terms & { issueDate: string | null }) {
  const issueDate = invoice.issueDate ?? businessDateString();
  return { status: InvoiceStatus.sent, issueDate, dueDate: dueDateFor(issueDate, invoice) };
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
  await createInvoiceForJobs([jobId]);
}

/** For a recurring job at a fixed price: one period, that of the reminder it's made from. */
export async function createPeriodInvoice(jobId: string, reminderId: string | null) {
  await createInvoiceForJobs([jobId], { reminderId });
}

/** For a recurring job billed per visit: the ticked visits. Ones that weren't completed yet are now. */
export async function createVisitsInvoice(jobId: string, reminderId: string | null, formData: FormData) {
  await createInvoiceForJobs([jobId], { reminderId, visitIds: formData.getAll("visitIds").map(String) });
}

type Locked = Awaited<ReturnType<typeof lockJobBilling>>["job"];

/** What a job puts on an invoice: a recurring one billed per visit its lines for each visit, any other its lines. */
function billableOf(job: Locked, visitIds?: string[]) {
  if (!billedAsRecurring(job) || storedBilling(job.billing).type === "fixed") {
    return { job: { ...job, lineItems: job.lineItems.map((line) => ({ ...line, serviceDate: null as string | null })) }, visits: [] };
  }
  const visits = visitIds ? job.appointments.filter((visit) => visitIds.includes(visit.id) && !visitIsBilled(visit)) : visitsToBill(job.appointments);
  const { lines, pricing } = perVisit(job.lineItems, pricingOf(job), visits.map((visit) => visit.startTime && businessDateString(visit.startTime)));
  return { job: { ...job, ...pricing, lineItems: lines }, visits };
}

/** One draft for all of these jobs together. */
async function createInvoiceForJobs(jobIds: string[], { visitIds, reminderId = null }: { visitIds?: string[]; reminderId?: string | null } = {}) {
  await requirePermission("view_financials");
  const defaults = await getSetting("billing.invoices");

  const result = await prisma.$transaction(async (tx) => {
    // Locks the jobs, so a double click can't make two invoices.
    const billing = [];
    for (const jobId of [...jobIds].sort()) billing.push(await lockJobBilling(tx, jobId));
    const billable = billing.map(({ job }) => billableOf(job, visitIds)).sort((a, b) => a.job.number - b.job.number);
    const jobs = billable.map(({ job }) => job);
    const first = jobs[0]!;
    const recurring = (job: { type: string; paymentSchedule: unknown[] }) => billedAsRecurring(job);
    if (jobs.length === 1) {
      if (billing[0]!.state.rows.length > 0) return { scheduled: true as const };
      if (!recurring(first) && first.invoices[0]) return { id: first.invoices[0].id };
      // A double click, or someone else was first.
      const taken = first.invoiceReminders.find((r) => r.id === reminderId && !reminderIsOpen(r))?.invoice
        ?? first.appointments.find((v) => visitIds?.includes(v.id) && visitIsBilled(v))?.invoices.find((i) => i.status !== "void");
      if (taken) return { id: taken.id };
    }
    const back = { customerId: first.customerId };
    if (jobs.some((job) => job.customerId !== first.customerId)) return { ...back, error: "customers" };
    if (billing.some(({ state }) => state.rows.length > 0)) return { ...back, error: "schedule" };
    if (jobs.some((job) => !recurring(job) && job.invoices.length > 0)) return { ...back, error: "invoiced" };
    const nothing = billable.find(({ job, visits }) => recurring(job) && storedBilling(job.billing).type === "visit" && visits.length === 0);
    if (nothing) return jobs.length === 1 ? { noVisits: true as const } : { ...back, error: "visits" };
    const combined = combineJobs(jobs);
    if (!combined) return { ...back, error: "tax" };

    const { lines, pricing } = combined;
    const now = Date.now();
    const visits = billable.flatMap((part) => part.visits.map(({ id }) => id));
    const settled = jobs.flatMap((job) => (recurring(job) ? remindersSettledBy(job, visits, reminderId) : []));
    // At a fixed price a reminder can be for a visit; that's on the invoice too.
    const theirs = jobs.flatMap((job) => job.invoiceReminders.flatMap((r) => (settled.includes(r.id) && r.appointmentId ? r.appointmentId : [])));
    await tx.appointment.updateMany({ where: { id: { in: visits } }, data: { status: "done" } });
    const created = await tx.invoice.create({
      data: {
        visits: { connect: [...new Set([...visits, ...theirs])].map((id) => ({ id })) },
        reminders: { connect: settled.map((id) => ({ id })) },
        customerId: first.customerId,
        propertyId: jobs.every((job) => job.propertyId === first.propertyId) ? first.propertyId : null,
        ...(await startTerms(tx, first.customerId, defaults)),
        jobs: { connect: jobs.map(({ id }) => ({ id })) },
        subject: jobs.map((job) => job.title).join(", ").slice(0, 200),
        message: defaults.message || null,
        ...pricing,
        total: totalsFor(lines, pricing).total,
        lineItems: {
          createMany: { data: lines.map((item, i) => ({
            inventoryItemId: item.inventoryItemId,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
            taxable: item.taxable,
            serviceDate: item.serviceDate,
            createdAt: new Date(now + i), // keeps them in the same order
          })) },
        },
      },
    });
    // A recurring job goes on until it's completed.
    await tx.job.updateMany({ where: { id: { in: jobs.filter((job) => !recurring(job)).map((job) => job.id) } }, data: { status: JobStatus.invoiced } });
    for (const job of jobs.filter(recurring)) await syncJobBilling(tx, job.id);
    return { id: created.id };
  }, { timeout: 30_000 }); // many visits, many lines

  // Billed in parts: the next payment on its schedule.
  if ("scheduled" in result) return createScheduledInvoice(jobIds[0]!, null);
  if ("noVisits" in result) redirect(`/jobs/${jobIds[0]}/invoice?error=visits`);
  if ("error" in result) redirect(`/invoices/new?customer=${result.customerId}&error=${result.error}`);
  refreshInvoice(result.id, jobIds);
  redirect(`/invoices/${result.id}`);
}

/** An empty draft that isn't for a job. */
async function createBlankInvoice(customerId: string, propertyId: string | null) {
  await requirePermission("view_financials");
  const [defaults, company] = await Promise.all([getSetting("billing.invoices"), getSetting("company.details")]);
  // Only the customer's own property counts.
  const property = propertyId ? await prisma.property.findFirst({ where: { id: propertyId, customerId }, select: { id: true } }) : null;
  const { id } = await prisma.invoice.create({
    data: {
      customerId,
      propertyId: property?.id ?? null,
      ...(await startTerms(prisma, customerId, defaults)),
      subject: `${company.name} - Invoice`,
      message: defaults.message || null,
      ...(await taxFor(property?.id ?? null)),
      total: 0,
    },
  });
  refreshInvoice(id, []);
  redirect(`/invoices/${id}`);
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
    const { lines, ...own } = progressInvoice({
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
        customerId: job.customerId,
        propertyId: job.propertyId,
        jobs: { connect: { id: jobId } },
        paymentScheduleItemId: row.id,
        ...(await startTerms(tx, job.customerId, defaults)),
        subject: `${job.title} - ${index + 1} of ${state.rows.length}`,
        message: defaults.message || null,
        ...pricing,
        ...own, // its discount, and its tax when that has to be set
        sharedDiscount: false, // as on the job, so its invoices add up to it
        total: totalsFor(lines, { ...pricing, ...own }).total,
        // Lines are listed oldest first; a millisecond apart keeps the job's order.
        lineItems: { create: lines.map((line, i) => ({ ...line, createdAt: new Date(now + i) })) },
      },
    });
    await syncJobBilling(tx, jobId);
    return { id: created.id, error: null };
  });

  if (result.id === null) redirect(`/jobs/${jobId}?error=${result.error}#billing`);
  refreshInvoice(result.id, [jobId]);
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
    await planReminders(tx, jobId); // a recurring job follows this schedule now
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
    await planReminders(tx, jobId);
    return true;
  });
  refreshJobBilling(jobId);
  if (!removed) redirect(`/jobs/${jobId}?error=schedule-invoiced#billing`);
}

/** The jobs ticked on the New Invoice page; none makes an empty invoice. */
export async function createInvoiceFromForm(customerId: string, formData: FormData) {
  const jobIds = [...new Set(formData.getAll("jobIds").map(String))];
  if (jobIds.length === 1) {
    // Billed per visit: first choose which ones.
    const job = await prisma.job.findUniqueOrThrow({ where: { id: jobIds[0] }, include: { paymentSchedule: true } });
    if (billedAsRecurring(job) && storedBilling(job.billing).type === "visit") redirect(`/jobs/${job.id}/invoice`);
  }
  if (jobIds.length > 0) await createInvoiceForJobs(jobIds);
  await createBlankInvoice(customerId, str(formData, "propertyId"));
}

export async function updateInvoice(invoiceId: string, formData: FormData) {
  await requirePermission("view_financials");
  const issueDate = str(formData, "issueDate");
  const terms = termsFrom(formData);
  if (issueDate && !isDateString(issueDate)) redirect(`/invoices/${invoiceId}/edit?error=1`);
  if (!terms) redirect(`/invoices/${invoiceId}/edit?error=1`);

  const jobIds = await prisma.$transaction(async (tx) => {
    const invoice = await lockEditable(tx, invoiceId);
    // Once sent it always has an issue date; only a draft's can be left open.
    const issued = issueDate ?? (invoice.status === "draft" ? null : invoice.issueDate);
    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        subject: str(formData, "subject"),
        message: str(formData, "message"),
        issueDate: issued,
        ...terms,
        // A copied invoice keeps its due date until the issue date or the terms change.
        ...(issued === invoice.issueDate && sameTerms(terms, invoice) ? {} : { dueDate: dueDateFor(issued, terms) }),
      },
    });
    return invoice.jobIds;
  });
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, jobIds);
  redirect(`/invoices/${invoiceId}`);
}

// ---- Status -------------------------------------------------------------------

export async function markInvoiceSent(invoiceId: string) {
  await requirePermission("view_financials");
  const jobIds = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.status === "draft") await tx.invoice.update({ where: { id: invoiceId }, data: sentData(invoice) });
    return invoice.jobIds;
  });
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, jobIds);
}

/** Back to draft: an invoice sent by mistake, or one that was voided. */
export async function markInvoiceDraft(invoiceId: string) {
  await requirePermission("view_financials");
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.payments.length > 0) return { jobIds: invoice.jobIds, error: "payments" };
    const scheduled = new Set<string>();
    for (const jobId of invoice.jobIds) {
      const { state, job } = await lockJobBilling(tx, jobId);
      if (billedAsRecurring(job)) {
        // Its visits may have been invoiced again since.
        const own = (list: { id: string }[]) => list.some((i) => i.id === invoiceId);
        const taken = job.appointments.some((v) => own(v.invoices) && v.invoices.some((i) => i.id !== invoiceId && i.status !== "void"));
        if (taken) return { jobIds: invoice.jobIds, error: "visits" };
        scheduled.add(jobId);
        continue;
      }
      if (state.rows.length === 0) {
        if (job.invoices.some((other) => other.id !== invoiceId)) return { jobIds: invoice.jobIds, error: "other" };
        continue;
      }
      scheduled.add(jobId);
      if (invoice.status === "void") {
        // Its payment may have been invoiced again, removed, or billed on the others since.
        const row = state.rows.find((r) => r.id === invoice.paymentScheduleItemId);
        if (!row || row.invoice) return { jobIds: invoice.jobIds, error: "slot" };
        if (toNumber(invoice.total) > state.remaining) return { jobIds: invoice.jobIds, error: "overbilled" };
      }
    }
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "draft", issueDate: null, dueDate: null } });
    for (const jobId of invoice.jobIds) {
      if (scheduled.has(jobId)) await syncJobBilling(tx, jobId);
      else await tx.job.update({ where: { id: jobId }, data: { status: JobStatus.invoiced } });
    }
    return { jobIds: invoice.jobIds, error: null };
  });
  if (!result.error) await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, result.jobIds);
  if (result.error) redirect(`/invoices/${invoiceId}?error=${result.error}`);
}

export async function voidInvoice(invoiceId: string) {
  await requirePermission("view_financials");
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.payments.length > 0) return { jobIds: invoice.jobIds, error: "payments" };
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "void" } });
    for (const jobId of invoice.jobIds) await syncJobBilling(tx, jobId);
    return { jobIds: invoice.jobIds, error: null };
  });
  if (!result.error) await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, result.jobIds);
  if (result.error) redirect(`/invoices/${invoiceId}?error=${result.error}`);
}

/**
 * Jobber's "Close Invoice", other than with a payment: written off as bad debt,
 * or marked as paid without one. QuickBooks isn't told; it's settled there by hand.
 */
export async function closeInvoice(invoiceId: string, as: "bad_debt" | "paid") {
  await requirePermission("view_financials");
  if (as !== "bad_debt" && as !== "paid") throw new Error("Unknown way to close an invoice");
  const invoice = await prisma.$transaction(async (tx) => {
    const locked = await lockInvoice(tx, invoiceId);
    if (locked.status !== "sent" && locked.status !== "overdue") throw new Error("Only an invoice that's owed can be closed");
    // Paid in full without a payment only makes sense when there is none.
    if (as === "paid" && locked.payments.length > 0) throw new Error("This invoice has payments. Record the rest as a payment.");
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: as } });
    return locked;
  });
  refreshInvoice(invoiceId, invoice.jobIds);
}

/** Owed again: one closed as bad debt or without a payment. */
export async function reopenInvoice(invoiceId: string) {
  await requirePermission("view_financials");
  const invoice = await prisma.$transaction(async (tx) => {
    const locked = await lockInvoice(tx, invoiceId);
    if (locked.status !== "bad_debt" && !(locked.status === "paid" && locked.payments.length === 0)) {
      throw new Error("Only an invoice closed without a payment can be reopened");
    }
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "sent" } });
    return locked;
  });
  refreshInvoice(invoiceId, invoice.jobIds);
}

// Only a draft: once it's been sent, it's voided instead, so it stays on record.
export async function deleteInvoice(invoiceId: string) {
  await requirePermission("view_financials");
  const jobIds = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.status !== "draft" || invoice.payments.length > 0) throw new Error("Only a draft can be deleted");
    // Its QuickBooks copy couldn't be voided yet; deleting would leave it there unseen.
    if (invoice.qboInvoiceId) return null;
    await tx.invoiceLineItem.deleteMany({ where: { invoiceId } });
    await tx.invoice.delete({ where: { id: invoiceId } });
    for (const jobId of invoice.jobIds) await syncJobBilling(tx, jobId);
    return invoice.jobIds;
  });
  if (!jobIds) redirect(`/invoices/${invoiceId}?error=inqbo`);
  refreshInvoice(invoiceId, jobIds);
  redirect("/invoices");
}

/** Tries again whatever QuickBooks refused last time (Retry on the invoice). */
export async function retryQuickBooks(invoiceId: string) {
  await requirePermission("view_financials");
  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { jobs: true } });
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, invoice.jobs.map((job) => job.id));
}

// ---- Lines, discount and tax ----------------------------------------------------

async function changeInvoice(invoiceId: string, change: (tx: Tx) => Promise<unknown>) {
  await requirePermission("view_financials");
  const jobIds = await prisma.$transaction(async (tx) => {
    const invoice = await lockEditable(tx, invoiceId);
    await change(tx);
    // A tax or total that was copied fits the lines it was billed on, not the changed ones.
    if (invoice.taxAmount !== null || invoice.billedTotal !== null) {
      await tx.invoice.update({ where: { id: invoiceId }, data: { taxAmount: null, billedTotal: null } });
    }
    await updateTotal(tx, invoiceId);
    return invoice.jobIds;
  });
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, jobIds);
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
    if (invoice.status === "void" || amount > balance) return { jobIds: invoice.jobIds, error: "toomuch" };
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
    return { jobIds: invoice.jobIds, error: null };
  });
  if (result.error) back(result.error);
  // A payment on a draft sends it, so QuickBooks gets it like any sent invoice.
  await syncToQuickBooks(invoiceId);
  refreshInvoice(invoiceId, result.jobIds);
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
  const jobIds = await prisma.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    await tx.payment.delete({ where: { id: paymentId, invoiceId } });
    // Still paid when the others cover it, e.g. it was recorded twice.
    const payments = invoice.payments.filter((p) => p.id !== paymentId);
    if (invoice.status === "paid" && (payments.length === 0 || invoiceBalance({ ...invoice, payments }) > 0)) {
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: InvoiceStatus.sent } });
    }
    return invoice.jobIds;
  });
  refreshInvoice(invoiceId, jobIds);
}
