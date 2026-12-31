// After a copy: which visits of the copied recurring jobs are on which invoice,
// and whether there's something to invoice, both as in Jobber. Server-only.

import type { Prisma } from "@prisma/client";
import { planReminders } from "../job-billing";
import { prisma } from "../prisma";
import { reminderIsOpen } from "../recurring-billing";
import { businessDateString } from "../time";
import type { JobberJob, JobberVisit } from "./map";

type Tx = Prisma.TransactionClient;

export async function matchRecurring(): Promise<void> {
  const jobs = await prisma.job.findMany({
    where: { type: "recurring" },
    select: { id: true, appointments: { select: { id: true, invoices: { select: { id: true } } } } },
  });
  if (jobs.length === 0) return;
  const visits = jobs.flatMap((job) => job.appointments);
  const [jobLinks, visitLinks, invoiceLinks] = await Promise.all([
    prisma.testingLink.findMany({ where: { kind: "job", removedAt: null, localId: { in: jobs.map((job) => job.id) } } }),
    prisma.testingLink.findMany({ where: { kind: "visit", removedAt: null, localId: { in: visits.map((visit) => visit.id) } } }),
    prisma.testingLink.findMany({ where: { kind: "invoice", removedAt: null, localId: { not: null } }, select: { externalId: true, localId: true } }),
  ]);

  const ours = new Map(invoiceLinks.map((link) => [link.externalId, link.localId!]));
  const copied = new Set(ours.values());
  const theirVisits = new Map(visitLinks.map((link) => [link.localId!, link.data as unknown as JobberVisit]));
  for (const visit of visits) {
    const theirs = theirVisits.get(visit.id);
    if (!theirs || theirs.invoice === undefined) continue; // made here, or Jobber didn't say
    const wanted = theirs.invoice ? ours.get(theirs.invoice.id) : undefined;
    const have = visit.invoices.map((invoice) => invoice.id);
    const wrong = have.filter((id) => copied.has(id) && id !== wanted); // an invoice made here stays
    const missing = wanted && !have.includes(wanted) ? [wanted] : [];
    if (wrong.length === 0 && missing.length === 0) continue;
    await prisma.appointment.update({
      where: { id: visit.id },
      data: { invoices: { disconnect: wrong.map((id) => ({ id })), connect: missing.map((id) => ({ id })) } },
    });
  }

  for (const link of jobLinks) {
    const { jobStatus } = link.data as unknown as JobberJob;
    if (jobStatus !== "archived") await prisma.$transaction((tx) => matchReminders(tx, link.localId!, jobStatus === "requires_invoicing"));
  }
}

/** Jobber doesn't give us its reminders, only whether the job requires invoicing. */
async function matchReminders(tx: Tx, jobId: string, required: boolean) {
  const today = businessDateString();
  const due = async () =>
    (await tx.jobInvoiceReminder.findMany({ where: { jobId, dueOn: { lte: today } }, include: { invoice: { select: { status: true } } } })).filter(reminderIsOpen);
  // First, as a finished job without reminders would be archived.
  if (required && (await due()).length === 0) await tx.jobInvoiceReminder.create({ data: { jobId, kind: "manual", dueOn: today } });
  await planReminders(tx, jobId);
  if (required) return;
  await tx.jobInvoiceReminder.updateMany({ where: { id: { in: (await due()).map((r) => r.id) } }, data: { dismissedAt: new Date() } });
}
