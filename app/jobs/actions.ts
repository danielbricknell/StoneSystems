"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { JobStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { can, requireAccess, requireLevel } from "@/lib/permissions";
import { allows, isOn } from "@/lib/permission-rules";
import { saveUploadedFile } from "@/lib/storage";
import { str } from "@/lib/form-data";
import { billedAsRecurring, planReminders, syncJobBilling, visitsChanged } from "@/lib/job-billing";
import { setVisitSchedule, syncJobSchedule } from "@/lib/job-schedule";
import { lineItemCost, lineItemData, newLineItemsData } from "@/lib/line-items";
import { pricingOf, readPricing, taxAfterMove, taxFor } from "@/lib/pricing";
import { SCHEDULE_PROBLEMS } from "@/lib/recurrence";
import { isReminderDay, readBilling, reminderIsOpen, storedBilling } from "@/lib/recurring-billing";
import { teamFrom, userIdsFrom, visitScheduleFrom, visitTimesFrom } from "@/lib/visit-form";

function refreshJob(jobId: string) {
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/schedule");
  revalidatePath("/customers", "layout");
}

// Saving a long recurring job's visits can take more than the usual 5 seconds.
const MANY_VISITS = { timeout: 30_000 };

/** From BillingFields. */
function billingFrom(formData: FormData) {
  try {
    return readBilling(JSON.parse(str(formData, "billing") ?? "null"));
  } catch {
    return null;
  }
}

// People who may only edit their own schedule can change the visits they're on.
async function requireVisitEdit(appointmentId: string) {
  const session = await requireSession();
  if (await can(session.userId, "schedule", "edit_all")) return;
  const own = await prisma.appointmentMember.count({ where: { appointmentId, userId: session.userId } });
  if (own === 0 || !(await can(session.userId, "schedule", "edit_own"))) throw new Error("You don't have permission to do that.");
}

async function requireOwnProperty(customerId: string, propertyId: string) {
  const property = await prisma.property.findFirst({ where: { id: propertyId, customerId } });
  if (!property) throw new Error("That property belongs to another customer");
}

export async function createJob(formData: FormData) {
  await requireLevel("jobs", "edit");

  const customerId = str(formData, "customerId");
  const propertyId = str(formData, "propertyId");
  const title = str(formData, "title");

  if (!customerId || !propertyId || !title) {
    throw new Error("Customer, property and title are required");
  }
  await requireOwnProperty(customerId, propertyId);

  // A recurring job gets all of its visits at once.
  const recurring = str(formData, "type") === "recurring";
  const schedule = recurring ? visitScheduleFrom(formData) : null;
  if (typeof schedule === "string") throw new Error(SCHEDULE_PROBLEMS[schedule]);
  const billing = recurring ? billingFrom(formData) : null;
  if (recurring && !billing) throw new Error("Choose how the job is billed");

  // Given dates, or "Schedule later", the job gets its first visit; with nobody
  // picked it's unassigned, as in Jobber.
  const instructions = str(formData, "instructions");
  const wantsVisit =
    !recurring &&
    (formData.get("later") !== null ||
      !!str(formData, "startTime") || !!str(formData, "endTime") || !!instructions || userIdsFrom(formData).length > 0);
  const times = wantsVisit ? visitTimesFrom(formData) : null;
  if (times === "missing") throw new Error("The visit needs a start and an end");
  if (times === "times") throw new Error("The visit has to end after it starts");

  const tax = await taxFor(propertyId);
  const job = await prisma.$transaction(async (tx) => {
    const created = await tx.job.create({
      data: {
        customerId,
        propertyId,
        type: recurring ? "recurring" : "one_off",
        title,
        description: str(formData, "description"),
        ...(billing ? { billing } : {}),
        ...tax,
      },
    });
    if (schedule) {
      await setVisitSchedule(tx, created.id, schedule, { instructions, userIds: userIdsFrom(formData) });
      await planReminders(tx, created.id, schedule.start);
    }
    if (times) {
      await tx.appointment.create({ data: { jobId: created.id, ...times, instructions, team: teamFrom(formData) } });
      await syncJobSchedule(tx, created.id);
    }
    return created;
  }, MANY_VISITS);

  refreshJob(job.id);
  redirect(`/jobs/${job.id}`);
}

export async function updateJob(jobId: string, formData: FormData) {
  await requireLevel("jobs", "edit");
  const propertyId = str(formData, "propertyId");
  const title = str(formData, "title");
  if (!propertyId || !title) throw new Error("Property and title are required");

  const job = await prisma.job.findUniqueOrThrow({
    where: { id: jobId },
    include: { invoices: { where: { status: { not: "void" } }, select: { id: true } } },
  });
  await requireOwnProperty(job.customerId, propertyId);
  // What's been invoiced already was taxed as it was.
  const tax = job.invoices.length === 0 ? await taxAfterMove(job, propertyId) : {};
  await prisma.$transaction([
    prisma.job.update({
      where: { id: jobId },
      data: {
        propertyId,
        title,
        description: str(formData, "description"),
        ...tax,
      },
    }),
    // The address on its own invoices goes with it.
    prisma.invoice.updateMany({
      where: { propertyId: job.propertyId, jobs: { some: { id: jobId }, every: { id: jobId } } },
      data: { propertyId },
    }),
  ]);
  refreshJob(jobId);
  redirect(`/jobs/${jobId}`);
}

// Jobber's "Create Similar Job": same customer, property and line items, not
// scheduled yet.
export async function createSimilarJob(jobId: string) {
  await requireLevel("jobs", "edit");
  const job = await prisma.job.findUniqueOrThrow({
    where: { id: jobId },
    include: { lineItems: { orderBy: { createdAt: "asc" } } },
  });
  const copy = await prisma.job.create({
    data: {
      customerId: job.customerId,
      propertyId: job.propertyId,
      type: job.type,
      title: job.title,
      description: job.description,
      ...(job.type === "recurring" ? { billing: storedBilling(job.billing) } : {}),
      ...pricingOf(job),
      lineItems: {
        create: job.lineItems.map((item) => ({
          inventoryItemId: item.inventoryItemId,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          taxable: item.taxable,
          unitCost: item.unitCost,
          createdAt: item.createdAt, // keeps them in the same order
        })),
      },
    },
  });
  refreshJob(copy.id);
  redirect(`/jobs/${copy.id}`);
}

// Only for a job made by mistake. Once there's time, files, costs or an invoice on
// it, it can be closed but not deleted.
export async function deleteJob(jobId: string) {
  await requireLevel("jobs", "delete");
  await prisma.$transaction(async (tx) => {
    const job = await tx.job.findUniqueOrThrow({
      where: { id: jobId },
      include: { _count: {
          select: { timeEntries: true, invoices: true, expenses: true, attachments: true, notes: true, subJobs: true },
        },
      },
    });
    if (Object.values(job._count).some((n) => n > 0)) {
      throw new Error("This job has time, expenses, files, notes or an invoice on it, so it can't be deleted. Close it instead.");
    }
    // What it came from goes back to how it was before converting.
    await tx.quote.updateMany({ where: { jobId }, data: { jobId: null, status: "accepted" } });
    await tx.serviceRequest.updateMany({
      where: { convertedJobId: jobId },
      data: { convertedJobId: null, status: "new" },
    });
    await tx.appointment.deleteMany({ where: { jobId } });
    await tx.jobLineItem.deleteMany({ where: { jobId } });
    await tx.job.delete({ where: { id: jobId } });
  });
  revalidatePath("/quotes", "layout");
  revalidatePath("/service-requests", "layout");
  revalidatePath("/schedule");
  revalidatePath("/jobs");
  redirect("/jobs");
}

/** A tax that was copied fits the lines it came with, not changed ones. */
const clearCopiedTax = (jobId: string) => prisma.job.update({ where: { id: jobId }, data: { taxAmount: null } });

export async function addJobLineItem(jobId: string, formData: FormData) {
  await requireAccess((a) => allows(a, "jobs", "edit") && isOn(a, "pricing"));
  const lines = await newLineItemsData(formData);
  await prisma.$transaction([
    prisma.jobLineItem.createMany({ data: lines.map((line) => ({ jobId, ...line })) }),
    clearCopiedTax(jobId),
  ]);
  refreshJob(jobId);
}

export async function updateJobLineItem(jobId: string, itemId: string, formData: FormData) {
  await requireAccess((a) => allows(a, "jobs", "edit") && isOn(a, "pricing"));
  await prisma.$transaction([
    prisma.jobLineItem.update({
      where: { id: itemId, jobId },
      data: { ...lineItemData(formData), ...lineItemCost(formData) },
    }),
    clearCopiedTax(jobId),
  ]);
  refreshJob(jobId);
}

export async function updateJobPricing(jobId: string, formData: FormData) {
  await requireAccess((a) => allows(a, "jobs", "edit") && isOn(a, "pricing"));
  await prisma.job.update({ where: { id: jobId }, data: { ...(await readPricing(formData)), taxAmount: null } });
  refreshJob(jobId);
}

export async function deleteJobLineItem(jobId: string, itemId: string) {
  await requireAccess((a) => allows(a, "jobs", "edit") && isOn(a, "pricing"));
  await prisma.$transaction([prisma.jobLineItem.delete({ where: { id: itemId, jobId } }), clearCopiedTax(jobId)]);
  refreshJob(jobId);
}

// Invoiced is set by creating an invoice, never by hand.
// "scheduled" reopens it.
const SETTABLE: JobStatus[] = ["scheduled", "completed", "closed"];

// `openVisits`: what happens to visits that aren't completed, when it's finished.
export async function setJobStatus(jobId: string, status: JobStatus, openVisits?: "complete" | "remove") {
  await requireLevel("jobs", "edit");
  if (!SETTABLE.includes(status)) throw new Error("Unknown job status");
  await prisma.$transaction(async (tx) => {
    await tx.job.update({ where: { id: jobId }, data: { status } });
    const open = { jobId, status: { not: "done" as const } };
    if (status !== "scheduled" && openVisits === "complete") await tx.appointment.updateMany({ where: open, data: { status: "done" } });
    if (status !== "scheduled" && openVisits === "remove") {
      await tx.appointment.deleteMany({ where: open });
      await syncJobSchedule(tx, jobId);
    }
    if (status === "completed") await syncJobBilling(tx, jobId); // may be invoiced in parts already
    else await visitsChanged(tx, jobId);
  });
  refreshJob(jobId);
}

// Back to open: Scheduled or New, depending on its visits.
export async function reopenJob(jobId: string) {
  await requireLevel("jobs", "edit");
  await prisma.$transaction(async (tx) => {
    const job = await tx.job.update({
      where: { id: jobId },
      data: { status: "new" },
      include: { _count: { select: { appointments: true } } },
    });
    if (job._count.appointments > 0) await syncJobSchedule(tx, jobId);
    await visitsChanged(tx, jobId);
  });
  refreshJob(jobId);
}

// ---- Visits -------------------------------------------------------------------

export async function scheduleJob(jobId: string, formData: FormData) {
  await requireLevel("schedule", "edit_all");

  const times = visitTimesFrom(formData);
  if (typeof times === "string") redirect(`/jobs/${jobId}?error=visit-${times}`);

  await prisma.$transaction(async (tx) => {
    await tx.appointment.create({
      data: { jobId, ...times, instructions: str(formData, "instructions"), team: teamFrom(formData) },
    });
    await syncJobSchedule(tx, jobId);
  });
  refreshJob(jobId);
}

/** Jobber's "Edit All Visits" of a recurring job. */
export async function updateIncompleteVisits(jobId: string, formData: FormData) {
  await requireLevel("schedule", "edit_all");
  const schedule = visitScheduleFrom(formData);
  if (typeof schedule === "string") redirect(`/jobs/${jobId}/visits?error=${schedule}`);
  await prisma.$transaction(async (tx) => {
    const job = await tx.job.findFirstOrThrow({ where: { id: jobId, type: "recurring" }, select: { scheduledStart: true } });
    await setVisitSchedule(tx, jobId, schedule, { instructions: str(formData, "instructions"), userIds: userIdsFrom(formData) });
    // Given its first dates, also the reminders that would have been due by now.
    await planReminders(tx, jobId, job.scheduledStart ? undefined : schedule.start);
  }, MANY_VISITS);
  refreshJob(jobId);
  redirect(`/jobs/${jobId}`);
}

export async function updateAppointment(appointmentId: string, jobId: string, formData: FormData) {
  await requireVisitEdit(appointmentId);
  const times = visitTimesFrom(formData);
  if (typeof times === "string") {
    redirect(`/jobs/${jobId}/visits/${appointmentId}?error=1`);
  }
  await prisma.$transaction(async (tx) => {
    await tx.appointment.update({
      where: { id: appointmentId, jobId },
      data: {
        ...times,
        status: formData.get("completed") ? "done" : "scheduled",
        instructions: str(formData, "instructions"),
        team: { deleteMany: {}, ...teamFrom(formData) },
      },
    });
    await syncJobSchedule(tx, jobId);
    await visitsChanged(tx, jobId);
  });
  refreshJob(jobId);
  redirect(`/jobs/${jobId}`);
}

// Completes a visit for everyone on it. The office can complete any visit; a
// technician only one they're on.
export async function setVisitDone(appointmentId: string, jobId: string, done: boolean) {
  const session = await requireLevel("schedule", "complete_own");
  const visit = await prisma.appointment.findFirstOrThrow({
    where: { id: appointmentId, jobId },
    include: { team: true },
  });
  if (!visit.team.some((member) => member.userId === session.userId)) await requireLevel("schedule", "edit_all");
  await prisma.$transaction(async (tx) => {
    await tx.appointment.update({
      where: { id: visit.id },
      data: { status: done ? "done" : "scheduled" },
    });
    await visitsChanged(tx, jobId);
  });
  refreshJob(jobId);
}

export async function removeAppointment(appointmentId: string, jobId: string) {
  await requireVisitEdit(appointmentId);

  await prisma.$transaction(async (tx) => {
    await tx.appointment.delete({ where: { id: appointmentId, jobId } });
    await syncJobSchedule(tx, jobId);
  });
  refreshJob(jobId);
  redirect(`/jobs/${jobId}`);
}

// ---- Billing of a recurring job ------------------------------------------------------

export async function updateJobBilling(jobId: string, formData: FormData) {
  await requireLevel("invoices", "edit");
  const billing = billingFrom(formData);
  if (!billing) redirect(`/jobs/${jobId}?error=billing#billing`);
  await prisma.$transaction(async (tx) => {
    const job = await tx.job.findFirstOrThrow({ where: { id: jobId, type: "recurring" }, include: { invoiceReminders: { include: { invoice: true } } } });
    const before = storedBilling(job.billing);
    await tx.job.update({ where: { id: jobId }, data: { billing } });
    // Another frequency starts afresh from today; what's done stays, and so do reminders someone added.
    if (before.frequency !== billing.frequency || JSON.stringify(before.repeat) !== JSON.stringify(billing.repeat)) {
      const old = job.invoiceReminders.filter((r) => r.kind !== "manual" && reminderIsOpen(r)).map((r) => r.id);
      await tx.jobInvoiceReminder.deleteMany({ where: { id: { in: old } } });
    }
    await planReminders(tx, jobId);
  });
  refreshJob(jobId);
  redirect(`/jobs/${jobId}#billing`);
}

export async function addInvoiceReminder(jobId: string, formData: FormData) {
  await requireLevel("invoices", "edit");
  const dueOn = str(formData, "dueOn");
  if (!isReminderDay(dueOn)) redirect(`/jobs/${jobId}?error=reminder#billing`);
  await prisma.$transaction(async (tx) => {
    const job = await tx.job.findUniqueOrThrow({ where: { id: jobId }, include: { paymentSchedule: true } });
    if (!billedAsRecurring(job)) throw new Error("Only a recurring job has invoice reminders");
    await tx.jobInvoiceReminder.create({ data: { jobId, kind: "manual", dueOn } });
  });
  refreshJob(jobId);
}

/** Nothing to invoice this time. It's kept as dismissed, so it isn't made again. */
export async function dismissInvoiceReminder(jobId: string, reminderId: string) {
  await requireLevel("invoices", "edit");
  await prisma.$transaction(async (tx) => {
    await tx.jobInvoiceReminder.updateMany({ where: { id: reminderId, jobId, dismissedAt: null }, data: { dismissedAt: new Date() } });
    await syncJobBilling(tx, jobId);
  });
  refreshJob(jobId);
}

export async function addJobNote(jobId: string, formData: FormData) {
  const session = await requireLevel("notes", "edit");
  const body = str(formData, "body");

  if (!body) throw new Error("Note body is required");

  await prisma.jobNote.create({
    data: { jobId, userId: session.userId, body },
  });

  revalidatePath(`/jobs/${jobId}`);
}

// Notes and photos can be removed by whoever added them, or by anyone who
// may delete all notes.
async function requireAuthorOrNotes(authorId: string) {
  const session = await requireSession();
  if (authorId !== session.userId && !(await can(session.userId, "notes", "delete"))) {
    throw new Error("You don't have permission to do that.");
  }
}

export async function deleteJobNote(noteId: string) {
  const note = await prisma.jobNote.findUniqueOrThrow({ where: { id: noteId } });
  await requireAuthorOrNotes(note.userId);
  await prisma.jobNote.delete({ where: { id: noteId } });
  revalidatePath(`/jobs/${note.jobId}`);
}

// Removes the photo or file from the job. The stored file itself is kept, so
// restoring a backup (which holds the records, not the files) still shows it.
export async function deleteJobAttachment(attachmentId: string) {
  const attachment = await prisma.jobAttachment.findUniqueOrThrow({ where: { id: attachmentId } });
  await requireAuthorOrNotes(attachment.uploadedBy);
  await prisma.jobAttachment.delete({ where: { id: attachmentId } });
  refreshJob(attachment.jobId);
}

export async function addJobAttachment(jobId: string, formData: FormData) {
  const session = await requireLevel("notes", "edit");
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    throw new Error("A file is required");
  }

  const fileUrl = await saveUploadedFile(file);

  await prisma.jobAttachment.create({
    data: {
      jobId,
      fileUrl,
      uploadedBy: session.userId,
    },
  });

  revalidatePath(`/jobs/${jobId}`);
}
