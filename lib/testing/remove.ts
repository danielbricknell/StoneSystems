// Deletes here what was deleted in Jobber, so the copy holds the same records.
// Server-only.
//
// Only records that were copied from Jobber, only after everything was read,
// and only once Jobber says of that one record that it's gone. One with
// something made here on it (a note, a payment, ...) stays, and is listed.

import type { Prisma, TestingLink } from "@prisma/client";
import { prisma } from "../prisma";
import { APP_AUTHOR, DELETED, labelFor } from "./check";
import { jobberRead } from "./jobber";
import type { JobberClient } from "./map";

type Tx = Prisma.TransactionClient;
/** One, several, and how many there are. */
type Count = [one: string, several: string, n: number];

// Each takes a request to Jobber. What doesn't fit in this time is for the next copy.
const TIME_MS = 20_000;

/** "1 note and 2 files", or null for nothing. */
function listed(...counts: Count[]): string | null {
  const some = counts.filter(([, , n]) => n > 0).map(([one, several, n]) => `${n} ${n === 1 ? one : several}`);
  return some.length ? new Intl.ListFormat("en-US").format(some) : null;
}

/** Deletes our record, or gives what is still on it. `data` is the record as it was in Jobber. */
type Remove = (tx: Tx, id: string, data: unknown) => Promise<string | null>;

// In this order: what hangs on a record goes before the record itself.
const REMOVE: Record<string, { root: string; remove: Remove }> = {
  expense: {
    root: "expense",
    async remove(tx, id) {
      const on = listed(["receipt", "receipts", await tx.expense.count({ where: { id, receiptUrl: { not: null } } })]);
      if (!on) await tx.expense.deleteMany({ where: { id } });
      return on;
    },
  },
  time: {
    root: "timeSheetEntry",
    async remove(tx, id) {
      await tx.timeEntry.deleteMany({ where: { id } });
      return null;
    },
  },
  invoice: {
    root: "invoice",
    async remove(tx, id) {
      const on = listed(["payment recorded here", "payments recorded here", await tx.payment.count({ where: { invoiceId: id, recordedBy: { not: null } } })]);
      if (on) return on;
      await tx.payment.deleteMany({ where: { invoiceId: id } });
      await tx.invoiceLineItem.deleteMany({ where: { invoiceId: id } });
      await tx.invoice.deleteMany({ where: { id } });
      return null;
    },
  },
  visit: {
    root: "visit",
    async remove(tx, id) {
      await tx.appointment.deleteMany({ where: { id } });
      return null;
    },
  },
  job: {
    root: "job",
    async remove(tx, id) {
      const job = await tx.job.findUnique({
        where: { id },
        select: { _count: { select: { notes: true, attachments: true, timeEntries: true, expenses: true, invoices: true, appointments: true, subJobs: true, paymentSchedule: true } } },
      });
      if (!job) return null;
      const n = job._count;
      const on = listed(
        ["note", "notes", n.notes], ["file", "files", n.attachments], ["time entry", "time entries", n.timeEntries], ["expense", "expenses", n.expenses],
        ["invoice", "invoices", n.invoices], ["visit", "visits", n.appointments], ["phase", "phases", n.subJobs], ["planned payment", "planned payments", n.paymentSchedule],
      );
      if (on) return on;
      await tx.quote.updateMany({ where: { jobId: id }, data: { jobId: null } });
      await tx.serviceRequest.updateMany({ where: { convertedJobId: id }, data: { convertedJobId: null } });
      await tx.jobLineItem.deleteMany({ where: { jobId: id } });
      await tx.job.delete({ where: { id } });
      return null;
    },
  },
  quote: {
    root: "quote",
    async remove(tx, id) {
      await tx.serviceRequest.updateMany({ where: { convertedQuoteId: id }, data: { convertedQuoteId: null } });
      await tx.quoteLineItem.deleteMany({ where: { quoteId: id } });
      await tx.quote.deleteMany({ where: { id } });
      return null;
    },
  },
  request: {
    root: "request",
    async remove(tx, id) {
      const on = listed(["time entry", "time entries", await tx.timeEntry.count({ where: { requestId: id } })]);
      if (!on) await tx.serviceRequest.deleteMany({ where: { id } }); // with its assessment
      return on;
    },
  },
  property: {
    root: "property",
    async remove(tx, id) {
      const property = await tx.property.findUnique({
        where: { id },
        select: { _count: { select: { jobs: true, quotes: true, serviceRequests: true, invoices: true, contactProperties: true } } },
      });
      if (!property) return null;
      const n = property._count;
      const on = listed(["job", "jobs", n.jobs], ["quote", "quotes", n.quotes], ["request", "requests", n.serviceRequests], ["invoice", "invoices", n.invoices], ["contact", "contacts", n.contactProperties]);
      if (!on) await tx.property.delete({ where: { id } });
      return on;
    },
  },
  customer: {
    root: "client",
    async remove(tx, id, data) {
      const theirs = (data as JobberClient).contacts.nodes.flatMap((c) => c.name?.trim() ?? []);
      const added = await tx.contact.count({ where: { customerId: id, name: { notIn: theirs } } });
      const customer = await tx.customer.findUnique({
        where: { id },
        select: { _count: { select: { jobs: true, quotes: true, serviceRequests: true, invoices: true, properties: true } } },
      });
      if (!customer) return null;
      const n = customer._count;
      const on = listed(["job", "jobs", n.jobs], ["quote", "quotes", n.quotes], ["request", "requests", n.serviceRequests], ["invoice", "invoices", n.invoices], ["property", "properties", n.properties], ["contact added here", "contacts added here", added]);
      if (on) return on;
      await tx.contact.deleteMany({ where: { customerId: id } });
      await tx.customer.delete({ where: { id } });
      return null;
    },
  },
};

/** Whether Jobber still has the record. Any other answer than yes or no is an error. */
async function stillInJobber(root: string, id: string): Promise<boolean> {
  try {
    const answer = await jobberRead<Record<string, { id: string } | null>>(`query($id: EncodedId!) { ${root}(id: $id) { id } }`, { id });
    return answer[root] !== null;
  } catch (err) {
    if (err instanceof Error && /not found/i.test(err.message)) return false;
    throw err;
  }
}

async function removeOne(link: TestingLink, { root, remove }: { root: string; remove: Remove }): Promise<void> {
  if (await stillInJobber(root, link.externalId)) {
    // Missed while reading: nothing happened to it.
    await prisma.testingLink.update({ where: { id: link.id }, data: { removedAt: null, problem: null } });
    return;
  }
  await prisma.$transaction(async (tx) => {
    const on = await remove(tx, link.localId!, link.data);
    await tx.testingLink.update({ where: { id: link.id }, data: on ? { problem: `Still here: it has ${on}` } : { localId: null, problem: null } });
    if (on) return;
    const done = { theirs: "Deleted", ours: "Deleted", status: "fixed", lastSeen: new Date(), notes: { create: { author: APP_AUTHOR, body: "Deleted here too." } } };
    const key = { kind: link.kind, externalId: link.externalId, field: DELETED };
    await tx.testingFinding.upsert({ where: { kind_externalId_field: key }, create: { ...key, label: labelFor(link.kind, link.data), ...done }, update: done });
  }, { maxWait: 20_000, timeout: 20_000 });
}

/** After a copy that read everything: what Jobber no longer has goes here too. */
export async function removeDeleted(): Promise<void> {
  const until = Date.now() + TIME_MS;
  for (const [kind, removal] of Object.entries(REMOVE)) {
    const gone = await prisma.testingLink.findMany({ where: { kind, removedAt: { not: null }, localId: { not: null } } });
    for (const link of gone) {
      if (Date.now() > until) return;
      try {
        await removeOne(link, removal);
      } catch (err) {
        console.error(`Deleting a copied ${kind} failed:`, err);
        const message = err instanceof Error ? err.message : String(err);
        await prisma.testingLink.update({ where: { id: link.id }, data: { problem: `Still here: ${message}`.slice(0, 300) } });
      }
    }
  }
}
