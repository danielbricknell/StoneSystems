// Copies Jobber into Stone Systems, one page at a time. Server-only.
//
// Each page is saved together with the place it got to, so a copy that stops
// carries on where it was, and two at once can't save the same page twice.
// Only a copy that read everything marks records as gone from Jobber, and
// then deletes them here (remove.ts).

import { PRESETS } from "../permission-rules";
import { matchRecurring } from "./recurring";
import { matchTerms } from "./terms";
import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { addCalendarDays, businessDateString, businessTimeToDate } from "../time";
import { countedLines, totalsFor } from "../totals";
import { getSetting, lockTaxRates, setSetting } from "../settings";
import { jobberConnection, jobberRead } from "./jobber";
import {
  addressText, invoiceFacts, invoiceJobs, jobDiscount, jobStatus, jobType, mapExpense, mapLine, mapPayments, mapPricing, mapQuoteLine, mapBilling, mapSchedule, mapTime, mapVisitTimes,
  partsOfRate, quoteStatus, requestStatus, sharesDiscount, wholeNumber,
  type JobberClient, type JobberExpense, type JobberInvoice, type JobberJob, type JobberPricing, type JobberProperty, type JobberQuote, type JobberRequest, type JobberTaxRate, type JobberTime,
  type JobberUser, type JobberVisit,
} from "./map";
import { readRealQuickBooks } from "./bring-payments";
import { compareEverything, reportProblem, settleError } from "./check";
import { removeDeleted } from "./remove";

type Tx = Prisma.TransactionClient;
type Page<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
type Context = { runId: string; adminId: string };
/** Our id for the record, why it can't be held here, or that it isn't finished in Jobber yet. */
type Saved = { localId: string } | { problem: string } | { wait: true };
type Stage<T extends { id: string } = { id: string }> = {
  label: string;
  query: string;
  /** Asked for instead when Jobber doesn't know a field in the query. */
  fallback?: string;
  page: number; // records a page, kept under Jobber's cost limit
  /** Jobber's own answers: they may change without the record having changed. */
  answers?: (keyof T)[];
  /** Jobber's answers in our words, for one that only matters when ours changes. */
  answerAs?: (record: T) => object;
  save: (tx: Tx, record: T, localId: string | null, context: Context) => Promise<Saved>;
};

// Raise it when what's saved for a record changes, so the next copy saves
// everything again and not only what changed in Jobber.
const RULES = 5;
// Jobber's API doesn't say how a payment was made.
const COPIED_METHOD = "Other";
const MAX_LINES = 100;
const LINES = `lineItems(first: ${MAX_LINES}) { nodes { name description quantity unitPrice unitCost taxable OPTIONAL } }`;
const PRICED = "discount { rate type } ";
const TAX = "taxDetails { totalTaxAmount totalTaxRate { name tax } } property { id taxRate { tax components { tax } } }";
const ADDRESS = "{ street1 street2 city province postalCode }";

const list = (root: string, fields: string) =>
  `query Copy($first: Int!, $after: String) { ${root}(first: $first, after: $after) { nodes { id ${fields} } pageInfo { hasNextPage endCursor } } }`;

// ---- Helpers --------------------------------------------------------------------

async function ours(tx: Tx, kind: string, external: { id: string } | null | undefined): Promise<string | null> {
  if (!external) return null;
  const link = await tx.testingLink.findUnique({ where: { kind_externalId: { kind, externalId: external.id } }, select: { localId: true } });
  return link?.localId ?? null;
}

// Records made while testing step aside when Jobber uses their number.
const MOVED_BY = 90_000;

async function freeNumber(tx: Tx, table: "quotes" | "jobs" | "invoices", number: number, keep: string) {
  const model = table === "quotes" ? tx.quote : table === "jobs" ? tx.job : tx.invoice;
  const holder = await (model as typeof tx.job).findUnique({ where: { number }, select: { id: true } });
  if (!holder || holder.id === keep) return;
  let moved = MOVED_BY + number;
  while (await (model as typeof tx.job).findUnique({ where: { number: moved }, select: { id: true } })) moved += MOVED_BY;
  await (model as typeof tx.job).update({ where: { id: holder.id }, data: { number: moved } });
}

/** New quotes, jobs and invoices carry on from Jobber's highest number, or from a higher one chosen in Settings. */
async function carryOnNumbers() {
  for (const table of ["quotes", "jobs", "invoices"] as const) {
    await prisma.$executeRawUnsafe(
      `SELECT setval('"${table}_number_seq"', GREATEST((SELECT COALESCE(max("number"), 1) FROM "${table}" WHERE "number" < ${MOVED_BY}),
        (SELECT last_value - CASE WHEN is_called THEN 0 ELSE 1 END FROM "${table}_number_seq"), 1))`,
    );
  }
}

type LineTable = {
  findMany(args: { where: object; orderBy: object; select: { id: true } }): Promise<{ id: string }[]>;
  update(args: { where: { id: string }; data: object }): Promise<unknown>;
  createMany(args: { data: object[] }): Promise<unknown>;
  deleteMany(args: { where: object }): Promise<unknown>;
};

/** Lines are changed in place, by position: invoices point at job lines. */
async function saveLines(table: unknown, parent: Record<string, string>, lines: object[], createdAt: string) {
  const model = table as LineTable;
  const existing = await model.findMany({ where: parent, orderBy: { createdAt: "asc" }, select: { id: true } });
  for (const [i, line] of lines.slice(0, existing.length).entries()) await model.update({ where: { id: existing[i]!.id }, data: line });
  const extra = existing.slice(lines.length).map((l) => l.id);
  if (extra.length) await model.deleteMany({ where: { id: { in: extra } } });
  // Listed oldest first, so each is made a moment after the one before.
  const start = new Date(createdAt).getTime();
  const added = lines.slice(existing.length).map((line, i) => ({ ...line, ...parent, createdAt: new Date(start + existing.length + i) }));
  if (added.length) await model.createMany({ data: added });
}

const tooManyLines = (record: { lineItems: { nodes: unknown[] } }) =>
  record.lineItems.nodes.length >= MAX_LINES ? { problem: `It has ${MAX_LINES} lines or more, too many to copy.` } : null;

// ---- The records, in the order they depend on each other ---------------------------

const users: Stage<JobberUser> = {
  label: "team",
  page: 50,
  query: list("users", "name { full } email { raw } phone { friendly } status"),
  async save(tx, user, localId) {
    const email = user.email.raw.trim() || `no-email-${user.id.replace(/[^A-Za-z0-9]/g, "")}@jobber.invalid`;
    const active = user.status !== "DEACTIVATED";
    if (!localId) {
      const same = await tx.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
      if (same) return { localId: same.id }; // already someone here: left exactly as they are
      // The old roles decide nothing any more, but the column needs one.
      const role = await tx.role.findFirst({ where: { name: "Field Tech" }, select: { id: true } });
      const depot = await tx.depot.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
      if (!role || !depot) return { problem: "Stone Systems needs an office and the Field Tech role first." };
      const made = await tx.user.create({
        // No password: they can't sign in until someone sets them up.
        data: { fullName: user.name.full, email, phone: user.phone?.friendly ?? null, roleId: role.id, depotId: depot.id, active, permissions: { ...PRESETS.fieldCrew, time: "own" } },
      });
      return { localId: made.id };
    }
    // Someone we made, and nobody has set up since, follows Jobber.
    await tx.user.updateMany({ where: { id: localId, passwordHash: null }, data: { fullName: user.name.full, phone: user.phone?.friendly ?? null, active } });
    return { localId };
  },
};

const customers: Stage<JobberClient> = {
  label: "customers",
  page: 40,
  query: list(
    "clients",
    `name phone email createdAt jobberWebUri isArchived billingAddress ${ADDRESS}
     contacts(first: 10) { nodes { name role isBillingContact phones(first: 1) { nodes { friendly } } emails(first: 1) { nodes { address } } } }`,
  ),
  async save(tx, client, localId) {
    const id = localId ?? randomUUID();
    const before = await tx.customer.findUnique({ where: { id }, select: { archivedAt: true } });
    const archivedAt = client.isArchived ? (before?.archivedAt ?? new Date()) : null;
    const data = { archivedAt, name: client.name.trim() || "(no name)", billingAddress: addressText(client.billingAddress), phone: client.phone, email: client.email };
    await tx.customer.upsert({ where: { id }, create: { id, ...data, createdAt: new Date(client.createdAt) }, update: data });
    // Matched by name; people someone added here stay.
    const known = new Map((await tx.contact.findMany({ where: { customerId: id } })).map((c) => [c.name, c.id]));
    const contacts = client.contacts.nodes.filter((c) => c.name?.trim());
    const main = Math.max(0, contacts.findIndex((c) => c.isBillingContact));
    for (const [i, c] of contacts.entries()) {
      const name = c.name!.trim();
      const details = { role: c.role, phone: c.phones.nodes[0]?.friendly ?? null, email: c.emails.nodes[0]?.address ?? null, isPrimary: i === main };
      const contactId = known.get(name);
      if (contactId) await tx.contact.update({ where: { id: contactId }, data: details });
      else known.set(name, (await tx.contact.create({ data: { customerId: id, name, ...details } })).id);
    }
    return { localId: id };
  },
};

/** Jobber's tax rates come with the properties; they're kept under the same id in Settings. */
async function saveTaxRate(tx: Tx, rate: JobberTaxRate | null, adminId: string): Promise<string | null> {
  if (!rate) return null;
  await lockTaxRates(tx);
  const { rates, defaultId } = await getSetting("billing.taxRates", tx);
  const parts = (rate.components ?? []).map((c) => c.tax);
  const now = { id: rate.id, name: rate.name.trim() || "Tax", rate: rate.tax, parts: parts.length > 1 ? parts : [] };
  const before = rates.find((r) => r.id === rate.id);
  if (before && sorted({ ...before }) === sorted(now)) return rate.id;
  await setSetting(
    "billing.taxRates",
    {
      rates: before ? rates.map((r) => (r === before ? now : r)) : [...rates, now],
      defaultId: !before && rate.default ? (defaultId ?? rate.id) : defaultId,
    },
    adminId,
    tx,
  );
  return rate.id;
}

/** The parts of the rate a record was taxed at; for one without a property, of our rate with the same name. */
async function taxParts(tx: Tx, taxDetails: JobberPricing["taxDetails"], own: { components: { tax: number }[] | null } | null | undefined): Promise<number[]> {
  const used = taxDetails?.totalTaxRate;
  if (!used?.tax) return [];
  const { rates } = await getSetting("billing.taxRates", tx);
  const known = rates.filter((r) => r.name === used.name && r.parts.length > 0);
  return partsOfRate(used.tax, (own?.components ?? []).map((c) => c.tax), known.find((r) => r.rate === used.tax)?.parts ?? known[0]?.parts);
}

const properties: Stage<JobberProperty> = {
  label: "properties",
  page: 50,
  query: list("properties", `name jobberWebUri client { id } address ${ADDRESS} taxRate { id name tax default components { tax } }`),
  async save(tx, property, localId, { adminId }) {
    const customerId = await ours(tx, "customer", property.client);
    if (!customerId) return { problem: "Its customer couldn't be found." };
    const id = localId ?? randomUUID();
    const data = { customerId, label: property.name || null, address: addressText(property.address), taxRateId: await saveTaxRate(tx, property.taxRate, adminId) };
    await tx.property.upsert({ where: { id }, create: { id, ...data }, update: data });
    return { localId: id };
  },
};

const REQUEST = `title requestStatus source createdAt jobberWebUri contactName email phone client { id } property { id }
  assessment { id allDay startAt endAt instructions isComplete completedAt TEAM }`;

const requests: Stage<JobberRequest> = {
  label: "requests",
  page: 50,
  query: list("requests", REQUEST.replace("TEAM", "assignedUsers(first: 15) { nodes { id } }")),
  fallback: list("requests", REQUEST.replace("TEAM", "")),
  answers: ["requestStatus"],
  answerAs: (request) => ({ status: requestStatus(request.requestStatus) }),
  async save(tx, request, localId, { adminId }) {
    const id = localId ?? randomUUID();
    const propertyId = await ours(tx, "property", request.property);
    const property = propertyId ? await tx.property.findUnique({ where: { id: propertyId }, select: { address: true } }) : null;
    const data = {
      title: request.title, status: requestStatus(request.requestStatus), customerName: request.contactName, customerEmail: request.email, customerPhone: request.phone,
      matchedCustomerId: await ours(tx, "customer", request.client), propertyId, propertyAddress: property?.address ?? null,
    };
    await tx.serviceRequest.upsert({
      where: { id },
      create: { id, ...data, source: "office", createdBy: adminId, receivedAt: new Date(request.createdAt), createdAt: new Date(request.createdAt) },
      update: data,
    });
    await saveAssessment(tx, id, request);
    return { localId: id };
  },
};

async function saveAssessment(tx: Tx, requestId: string, { assessment }: JobberRequest) {
  if (!assessment) {
    await tx.assessment.deleteMany({ where: { requestId } });
    return;
  }
  const done = assessment.completedAt ?? assessment.endAt ?? assessment.startAt;
  const data = {
    ...mapVisitTimes(assessment),
    instructions: assessment.instructions,
    completedAt: assessment.isComplete ? (done ? new Date(done) : new Date()) : null,
  };
  const { id } = await tx.assessment.upsert({ where: { requestId }, create: { requestId, ...data }, update: data });
  if (!assessment.assignedUsers) return;
  const team = await teamOf(tx, assessment.assignedUsers.nodes);
  await tx.assessmentMember.deleteMany({ where: { assessmentId: id } });
  await tx.assessmentMember.createMany({ data: team.map((userId) => ({ assessmentId: id, userId })) });
}

/** Our people for those Jobber has on a visit or assessment. */
async function teamOf(tx: Tx, members: { id: string }[]): Promise<string[]> {
  const team = new Set<string>();
  for (const member of members) {
    const userId = await ours(tx, "user", member);
    if (userId) team.add(userId);
  }
  return [...team];
}

/** Jobber's tax, when ours would come out different: a copied record has the same figures as in Jobber. */
const exactTax = (lines: Parameters<typeof totalsFor>[0], pricing: Parameters<typeof totalsFor>[1], tax: number) => ({
  taxAmount: totalsFor(lines, pricing).tax === tax ? null : tax,
});

const quotes: Stage<JobberQuote> = {
  label: "quotes",
  page: 10,
  query: list(
    "quotes",
    `quoteNumber title message quoteStatus sentAt createdAt jobberWebUri client { id } request { id } salesperson { id }
     amounts { subtotal discountAmount taxAmount total depositAmount } ${PRICED} ${TAX} ${LINES.replace("OPTIONAL", "optional recommended")}`,
  ),
  answers: ["amounts"],
  answerAs: (quote) => ({ tax: quote.amounts.taxAmount }),
  async save(tx, quote, localId, { adminId }) {
    const number = wholeNumber(quote.quoteNumber);
    const full = tooManyLines(quote);
    if (full) return full;
    if (number === null) return { problem: `Our quote numbers are whole numbers; this one is "${quote.quoteNumber}".` };
    const customerId = await ours(tx, "customer", quote.client);
    if (!customerId) return { problem: "Its customer couldn't be found." };
    const id = localId ?? randomUUID();
    await freeNumber(tx, "quotes", number, id);
    const lines = quote.lineItems.nodes.map(mapQuoteLine);
    const worked = mapPricing(quote, await taxParts(tx, quote.taxDetails, quote.property?.taxRate));
    const pricing = { ...worked, ...exactTax(countedLines(lines), worked, quote.amounts.taxAmount) };
    const data = {
      number, customerId, propertyId: await ours(tx, "property", quote.property), title: quote.title || null, status: quoteStatus(quote.quoteStatus),
      notes: quote.message, ...pricing, total: totalsFor(countedLines(lines), pricing).total, sentAt: quote.sentAt ? new Date(quote.sentAt) : null,
      createdBy: (await ours(tx, "user", quote.salesperson)) ?? adminId,
    };
    await tx.quote.upsert({ where: { id }, create: { id, ...data, createdAt: new Date(quote.createdAt) }, update: data });
    await saveLines(tx.quoteLineItem, { quoteId: id }, lines, quote.createdAt);
    const requestId = await ours(tx, "request", quote.request);
    // A request leads to one quote here, and the other way round.
    if (requestId && !(await tx.serviceRequest.findUnique({ where: { convertedQuoteId: id } }))) {
      await tx.serviceRequest.updateMany({ where: { id: requestId, convertedQuoteId: null }, data: { convertedQuoteId: id } });
    }
    return { localId: id };
  },
};

// `schedule` (of its visits and its invoices) is asked for only while Jobber gives it.
const jobFields = (schedule: string) =>
  `jobNumber title instructions jobStatus jobType billingType startAt endAt completedAt createdAt jobberWebUri total ${schedule}
   client { id } quote { id } request { id } ${TAX} ${LINES.replace("OPTIONAL", "")}`;

const jobs: Stage<JobberJob> = {
  label: "jobs",
  page: 10,
  query: list("jobs", jobFields("visitSchedule { startDate startTime endDate endTime recurrenceSchedule { calendarRule } } invoiceSchedule { billingFrequency recurrenceSchedule { calendarRule } }")),
  fallback: list("jobs", jobFields("")),
  // Its hours come with today's date, so they'd look changed every day.
  answers: ["visitSchedule", "invoiceSchedule"],
  answerAs: (job) => ({ schedule: mapSchedule(job), billing: mapBilling(job) }),
  async save(tx, job, localId) {
    const full = tooManyLines(job);
    if (full) return full;
    const customerId = await ours(tx, "customer", job.client);
    const propertyId = await ours(tx, "property", job.property);
    if (!customerId || !propertyId) return { problem: "Its customer or property couldn't be found." };
    const id = localId ?? randomUUID();
    await freeNumber(tx, "jobs", job.jobNumber, id);
    const quoteId = await ours(tx, "quote", job.quote);
    const quote = quoteId ? await tx.quote.findUnique({ where: { id: quoteId }, select: { discountType: true, discountValue: true } }) : null;
    const lines = job.lineItems.nodes.map(mapLine);
    const tax = mapPricing({ discount: null, taxDetails: job.taxDetails }, await taxParts(tx, job.taxDetails, job.property?.taxRate));
    const pricing = { ...tax, ...jobDiscount(lines, job, quote) };
    const data = {
      number: job.jobNumber, customerId, propertyId, type: jobType(job.jobType), status: jobStatus(job), title: job.title?.trim() || `Job #${job.jobNumber}`,
      description: job.instructions, ...(job.visitSchedule === undefined ? {} : { visitSchedule: mapSchedule(job) ?? Prisma.DbNull }), scheduledStart: job.startAt ? new Date(job.startAt) : null, scheduledEnd: job.endAt ? new Date(job.endAt) : null,
      billing: mapBilling(job), // undefined leaves it as it is
      actualEnd: job.completedAt ? new Date(job.completedAt) : null, ...pricing, ...exactTax(lines, pricing, job.taxDetails?.totalTaxAmount ?? 0),
    };
    await tx.job.upsert({ where: { id }, create: { id, ...data, createdAt: new Date(job.createdAt) }, update: data });
    await saveLines(tx.jobLineItem, { jobId: id }, lines, job.createdAt);
    if (quoteId) await tx.quote.update({ where: { id: quoteId }, data: { jobId: id } });
    const requestId = await ours(tx, "request", job.request);
    if (requestId && !(await tx.serviceRequest.findUnique({ where: { convertedJobId: id } }))) {
      await tx.serviceRequest.updateMany({ where: { id: requestId, convertedJobId: null }, data: { convertedJobId: id } });
    }
    return { localId: id };
  },
};

const VISIT = "allDay startAt endAt isComplete visitStatus instructions createdAt job { id jobNumber } assignedUsers(first: 15) { nodes { id } }";

const visits: Stage<JobberVisit> = {
  label: "visits",
  page: 100,
  query: list("visits", `${VISIT} invoice { id }`),
  fallback: list("visits", VISIT),
  answers: ["visitStatus", "invoice"], // its invoice is matched at the end (recurring.ts)
  async save(tx, visit, localId) {
    const jobId = await ours(tx, "job", visit.job);
    if (!jobId) return { problem: "Its job couldn't be found." };
    const times = mapVisitTimes(visit);
    const id = localId ?? randomUUID();
    const data = { jobId, ...times, instructions: visit.instructions, status: visit.isComplete ? ("done" as const) : ("scheduled" as const) };
    await tx.appointment.upsert({ where: { id }, create: { id, ...data, createdAt: new Date(visit.createdAt) }, update: data });
    const team = await teamOf(tx, visit.assignedUsers?.nodes ?? []);
    await tx.appointmentMember.deleteMany({ where: { appointmentId: id } });
    await tx.appointmentMember.createMany({ data: team.map((userId) => ({ appointmentId: id, userId })) });
    return { localId: id };
  },
};

const MAX_PAYMENTS = 50;
const MAX_JOBS = 10;

const INVOICE = `invoiceNumber subject message invoiceStatus issuedDate dueDate NET createdAt jobberWebUri client { id }
   properties(first: 2) { nodes { id } } jobs(first: ${MAX_JOBS}) { nodes { id jobNumber } } archivedJobs(first: ${MAX_JOBS}) { nodes { id jobNumber } }
   amounts { subtotal discountAmount taxAmount total invoiceBalance } ${PRICED} taxDetails { totalTaxAmount totalTaxRate { name tax } } taxRate { tax components { tax } }
   paymentRecords(first: ${MAX_PAYMENTS}) { nodes { id amount entryDate adjustmentType } }
   ${LINES.replace("unitCost ", "").replace("OPTIONAL", "")}`;

const invoices: Stage<JobberInvoice> = {
  label: "invoices",
  page: 7,
  query: list("invoices", INVOICE.replace("NET", "invoiceNet")),
  fallback: list("invoices", INVOICE.replace("NET", "")),
  answers: ["amounts", "invoiceStatus"],
  // Falling due isn't a change; being sent, paid or voided is, and so is another tax or total.
  answerAs: (invoice) => ({
    status: invoice.invoiceStatus === "paid" ? "paid" : invoiceFacts(invoice).status, tax: invoice.amounts.taxAmount, total: invoice.amounts.total,
  }),
  async save(tx, invoice, localId) {
    const number = wholeNumber(invoice.invoiceNumber);
    const full = tooManyLines(invoice);
    if (full) return full;
    if (invoice.paymentRecords.nodes.length >= MAX_PAYMENTS) return { problem: `It has ${MAX_PAYMENTS} payments or more, too many to copy.` };
    if (number === null) return { problem: `Our invoice numbers are whole numbers; this one is "${invoice.invoiceNumber}".` };
    if (Math.max(invoice.jobs.nodes.length, invoice.archivedJobs.nodes.length) >= MAX_JOBS) return { problem: `It's for ${MAX_JOBS} jobs or more, too many to copy.` };
    const customerId = await ours(tx, "customer", invoice.client);
    if (!customerId) return { problem: "Its customer couldn't be found." };
    const jobs: { id: string }[] = [];
    for (const job of invoiceJobs(invoice)) {
      const jobId = await ours(tx, "job", job);
      if (!jobId) return { problem: `Its job #${job.jobNumber} couldn't be found.` };
      jobs.push({ id: jobId });
    }
    const [property, another] = invoice.properties.nodes;
    const propertyId = another ? null : await ours(tx, "property", property);

    const id = localId ?? randomUUID();
    // Two copied ones would keep taking the number from each other.
    const holder = await tx.invoice.findUnique({ where: { number }, select: { id: true } });
    if (holder && holder.id !== id && (await tx.testingLink.count({ where: { kind: "invoice", localId: holder.id, removedAt: null } }))) {
      return { problem: `Jobber has another invoice with number ${number}. Ours have a number each.` };
    }
    await freeNumber(tx, "invoices", number, id);

    const { status, ...facts } = invoiceFacts(invoice);
    const lines = invoice.lineItems.nodes.map((line) => {
      const { unitCost: _cost, ...rest } = mapLine(line); // invoices don't keep a cost
      return rest;
    });
    // The customer was billed Jobber's tax and total, so those stay on it, also when its total isn't the sum of the rest.
    const worked = mapPricing(invoice, await taxParts(tx, invoice.taxDetails, invoice.taxRate));
    const taxAmount = invoice.amounts.taxAmount;
    const figures = { ...worked, taxAmount, sharedDiscount: sharesDiscount(lines, worked, taxAmount) };
    const total = invoice.amounts.total;
    const pricing = { ...figures, billedTotal: totalsFor(lines, figures).total === total ? null : total };
    const data = { number, customerId, propertyId, ...facts, ...pricing, total, status };
    await tx.invoice.upsert({
      where: { id },
      create: { id, ...data, jobs: { connect: jobs }, createdAt: new Date(invoice.createdAt) },
      update: { ...data, jobs: { set: jobs } },
    });
    await saveLines(tx.invoiceLineItem, { invoiceId: id }, lines, invoice.createdAt);

    // Those we copied before; one recorded here by someone stays. One brought from
    // the real QuickBooks may be among Jobber's now; if not, it's brought back at the end.
    await tx.payment.deleteMany({ where: { invoiceId: id, recordedBy: null } });
    await tx.payment.createMany({ data: mapPayments(invoice.paymentRecords.nodes).map(({ amount, paidOn }) => ({ invoiceId: id, amount, paidOn, method: COPIED_METHOD })) });
    // Paid once it covers what the customer was billed.
    // Jobber can also mark an invoice as paid without a payment; that counts here too.
    const payments = await tx.payment.findMany({ where: { invoiceId: id }, select: { amount: true } });
    const paid = Math.round(payments.reduce((sum, p) => sum + p.amount.toNumber() * 100, 0));
    const covered = payments.length > 0 && paid >= Math.round(total * 100);
    if (status === "sent" && (covered || invoice.invoiceStatus === "paid")) {
      await tx.invoice.update({ where: { id }, data: { status: "paid" } });
    }
    return { localId: id };
  },
};

const TIME = "startAt endAt finalDuration ticking label timeSheetCategory note labourRate approved createdAt user { id name { full } } approvedBy { id } job { id jobNumber }";

/** Our request for the assessment the time is on. */
async function requestOfAssessment(tx: Tx, assessmentId: string) {
  const link = await tx.testingLink.findFirst({
    where: { kind: "request", localId: { not: null }, data: { path: ["assessment", "id"], equals: assessmentId } },
    select: { localId: true },
  });
  return link?.localId ?? null;
}

const time: Stage<JobberTime> = {
  label: "hours",
  page: 100,
  query: list("timeSheetEntries", `${TIME} targetItem { __typename ... on Assessment { id } }`),
  fallback: list("timeSheetEntries", TIME),
  async save(tx, entry, localId) {
    if (entry.ticking) return { wait: true };
    const userId = await ours(tx, "user", entry.user);
    if (!userId) return { problem: "Its team member couldn't be found." };
    const jobId = await ours(tx, "job", entry.job);
    if (entry.job && !jobId) return { problem: "Its job couldn't be found." };
    const assessment = !jobId && entry.targetItem?.__typename === "Assessment" ? (entry.targetItem.id ?? null) : null;
    const requestId = assessment ? await requestOfAssessment(tx, assessment) : null;
    if (assessment && !requestId) return { problem: "Its assessment couldn't be found." };
    const id = localId ?? randomUUID();
    const data = { userId, ...mapTime(entry, jobId, requestId), approvedBy: entry.approved ? await ours(tx, "user", entry.approvedBy) : null };
    await tx.timeEntry.upsert({ where: { id }, create: { id, ...data, createdAt: new Date(entry.createdAt) }, update: data });
    return { localId: id };
  },
};

const expenses: Stage<JobberExpense> = {
  label: "expenses",
  page: 100,
  query: list("expenses", "title description date total createdAt enteredBy { id } reimbursableTo { id } linkedJob { id jobNumber }"),
  async save(tx, expense, localId, { adminId }) {
    const jobId = await ours(tx, "job", expense.linkedJob);
    if (expense.linkedJob && !jobId) return { problem: "Its job couldn't be found." };
    const id = localId ?? randomUUID();
    const data = {
      ...mapExpense(expense), jobId, enteredBy: (await ours(tx, "user", expense.enteredBy)) ?? adminId, reimburseToId: await ours(tx, "user", expense.reimbursableTo),
    };
    await tx.expense.upsert({ where: { id }, create: { id, ...data, createdAt: new Date(expense.createdAt) }, update: data });
    return { localId: id };
  },
};

const STAGES = {
  user: users, customer: customers, property: properties, request: requests, quote: quotes, job: jobs, visit: visits,
  invoice: invoices, time, expense: expenses,
} as const;
type Kind = keyof typeof STAGES;
const ORDER = Object.keys(STAGES) as Kind[];
const ROOTS: Record<Kind, string> = {
  user: "users", customer: "clients", property: "properties", request: "requests", quote: "quotes", job: "jobs", visit: "visits",
  invoice: "invoices", time: "timeSheetEntries", expense: "expenses",
};
const CHECK = "check"; // everything read: compare next
const COMPARING = "comparing";

// ---- Running ------------------------------------------------------------------------

export type CopyProgress = { runId: string; state: "more" | "complete" | "failed" | "busy"; doing: string; counts: Record<string, number>; error?: string };

// A run nobody has moved on for this long has stopped.
const STOPPED_MS = 2 * 60 * 1000;
// An unfinished run older than this is left; a new one reads everything again.
const TOO_OLD_MS = 6 * 60 * 60 * 1000;

/** Starts a copy, or takes up one that stopped. "busy": one is running now, and it isn't `carryOn`. */
export async function startCopy({ carryOn }: { carryOn?: string | null } = {}): Promise<{ runId: string; busy: boolean }> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(731001)`;
    const last = await tx.testingRun.findFirst({ orderBy: { startedAt: "desc" } });
    if (last && last.status !== "complete") {
      if (last.status === "running" && last.id !== carryOn && Date.now() - last.progressAt.getTime() < STOPPED_MS) return { runId: last.id, busy: true };
      const old = Date.now() - last.startedAt.getTime() > TOO_OLD_MS;
      await tx.testingRun.update({
        where: { id: last.id },
        data: old ? { status: "failed", error: last.error ?? "It stopped and wasn't continued.", finishedAt: last.finishedAt ?? new Date() }
          : { status: "running", error: null, finishedAt: null, progressAt: new Date() },
      });
      if (!old) return { runId: last.id, busy: false };
    }
    const run = await tx.testingRun.create({ data: { status: "running", stage: ORDER[0]! } });
    return { runId: run.id, busy: false };
  });
}

/** What a record is saved from: the same text means there's nothing to save. */
const saveable = (stage: Stage, record: object) => {
  const keys: readonly string[] = stage.answers ?? [];
  return sorted([Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key))), stage.answerAs?.(record as { id: string })]);
};

/** The same text for the same content; the database keeps keys in its own order. */
function sorted(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );
}

const LOCAL: Record<Kind, (tx: Tx, ids: string[]) => Promise<{ id: string }[]>> = {
  user: (tx, ids) => tx.user.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  customer: (tx, ids) => tx.customer.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  property: (tx, ids) => tx.property.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  request: (tx, ids) => tx.serviceRequest.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  quote: (tx, ids) => tx.quote.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  job: (tx, ids) => tx.job.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  visit: (tx, ids) => tx.appointment.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  invoice: (tx, ids) => tx.invoice.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  time: (tx, ids) => tx.timeEntry.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  expense: (tx, ids) => tx.expense.findMany({ where: { id: { in: ids } }, select: { id: true } }),
};

async function savePage(kind: Kind, records: { id: string }[], context: Context, tx: Tx) {
  const stage = STAGES[kind] as unknown as Stage;
  const links = new Map(
    (await tx.testingLink.findMany({ where: { kind, externalId: { in: records.map((r) => r.id) } } })).map((l) => [l.externalId, l]),
  );
  const here = new Set((await LOCAL[kind](tx, [...links.values()].flatMap((l) => l.localId ?? []))).map((r) => r.id));
  const unchanged: string[] = [];
  for (const read of records) {
    const record = { ...read, copiedBy: RULES };
    const link = links.get(record.id);
    const localId = link?.localId && here.has(link.localId) ? link.localId : null;
    const data = record as unknown as Prisma.InputJsonValue;
    if (link && localId && !link.problem && saveable(stage, link.data as object) === saveable(stage, record)) {
      if (sorted(link.data) === sorted(record)) unchanged.push(link.id);
      else await tx.testingLink.update({ where: { id: link.id }, data: { data, seenRunId: context.runId, removedAt: null } });
      continue;
    }
    // One that can't be held any more keeps pointing at what we copied before.
    const saved = await stage.save(tx, record, localId, context);
    const fields = { data, seenRunId: context.runId, removedAt: null, localId: "localId" in saved ? saved.localId : localId, problem: "problem" in saved ? saved.problem : null };
    await tx.testingLink.upsert({
      where: { kind_externalId: { kind, externalId: record.id } },
      create: { kind, externalId: record.id, ...fields },
      update: fields,
    });
  }
  if (unchanged.length) await tx.testingLink.updateMany({ where: { id: { in: unchanged } }, data: { seenRunId: context.runId, removedAt: null } });
}

/** Reads the real QuickBooks, if it's connected and compared. A problem there doesn't stop the copy of Jobber. */
async function quickBooksRead(runId: string): Promise<boolean> {
  if (!(await getSetting("testing.jobber")).kinds.includes("quickbooks")) return false;
  try {
    const read = await readRealQuickBooks(runId);
    if (read) await settleError("quickbooks");
    return read;
  } catch (err) {
    console.error("Reading the real QuickBooks failed:", err);
    await reportProblem("quickbooks", "Reading the real QuickBooks", (err instanceof Error ? err.message : String(err)).slice(0, 500));
    return false;
  }
}

// A field (or kind of record) Jobber doesn't have, or doesn't let us see.
const FIELD_PROBLEM = /doesn't exist on type|hidden due to permission|non-nullable field|can't be spread inside|no such type/i;

async function readPage(stage: Stage, after: string | null) {
  const variables = { first: stage.page, after };
  try {
    const answer = await jobberRead<Record<string, Page<{ id: string }>>>(stage.query, variables);
    if (stage.fallback) await settleError(`fields: ${stage.label}`);
    return answer;
  } catch (err) {
    if (!stage.fallback || !(err instanceof Error) || !FIELD_PROBLEM.test(err.message)) throw err;
    console.error(`Reading ${stage.label} without a field Jobber doesn't have:`, err.message);
    await reportProblem(`fields: ${stage.label}`, `Copying ${stage.label}`, err.message);
    return jobberRead<Record<string, Page<{ id: string }>>>(stage.fallback, variables);
  }
}

/** Moves a copy on until it's done or `until` is reached. */
export async function continueCopy(runId: string, until: Date): Promise<CopyProgress> {
  let run = await prisma.testingRun.findUniqueOrThrow({ where: { id: runId } });
  const progress = (state: CopyProgress["state"], error?: string): CopyProgress => ({
    runId, state, error, counts: run.counts as Record<string, number>,
    doing: run.stage in STAGES ? `Copying ${STAGES[run.stage as Kind].label}` : "Comparing",
  });
  if (run.status !== "running") return progress(run.status as "complete" | "failed", run.error ?? undefined);

  try {
    const admin = await prisma.user.findFirstOrThrow({ where: { isAdmin: true, active: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
    while (run.stage in STAGES) {
      if (new Date() >= until) return progress("more");
      const kind = run.stage as Kind;
      const answer = await readPage(STAGES[kind] as unknown as Stage, run.cursor);
      const { nodes, pageInfo } = answer[ROOTS[kind]]!;
      const next = pageInfo.hasNextPage ? { stage: kind, cursor: pageInfo.endCursor } : { stage: ORDER[ORDER.indexOf(kind) + 1] ?? CHECK, cursor: null };
      const counts = { ...(run.counts as Record<string, number>) };
      counts[kind] = (counts[kind] ?? 0) + nodes.length;

      const { cursor, stage } = run;
      const moved = await prisma.$transaction(
        async (tx) => {
          // Only whoever is still at this place may save the page.
          const mine = await tx.testingRun.updateMany({
            where: { id: runId, status: "running", stage, cursor },
            data: { ...next, counts, progressAt: new Date() },
          });
          if (mine.count === 0) return false;
          await savePage(kind, nodes, { runId, adminId: admin.id }, tx);
          return true;
        },
        { maxWait: 20_000, timeout: 60_000 },
      );
      if (!moved) return progress("busy");
      run = await prisma.testingRun.findUniqueOrThrow({ where: { id: runId } });
    }
    if (new Date() >= until) return progress("more");

    const mine = await prisma.testingRun.updateMany({
      where: { id: runId, status: "running", OR: [{ stage: CHECK }, { stage: COMPARING, progressAt: { lt: new Date(Date.now() - STOPPED_MS) } }] },
      data: { stage: COMPARING, progressAt: new Date() },
    });
    if (mine.count === 0) return progress("busy");
    await prisma.testingLink.updateMany({ where: { kind: { in: ORDER }, seenRunId: { not: runId }, removedAt: null }, data: { removedAt: new Date(), problem: null } });
    await removeDeleted();
    await matchRecurring();
    await matchTerms();
    await carryOnNumbers();
    await compareEverything({ quickBooks: await quickBooksRead(runId) });
    await settleError("copy");
    run = await prisma.testingRun.update({ where: { id: runId }, data: { status: "complete", finishedAt: new Date(), progressAt: new Date() } });
    return progress("complete");
  } catch (err) {
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    console.error("Copying Jobber failed:", err);
    run = await prisma.testingRun.update({ where: { id: runId }, data: { status: "failed", error, finishedAt: new Date(), ...(run.stage in STAGES ? {} : { stage: CHECK }) } });
    await reportProblem("copy", "Copying from Jobber", `Stopped while ${progress("failed").doing.toLowerCase()}: ${error}`);
    return progress("failed", error);
  }
}

export async function lastRuns() {
  const [last, complete] = await Promise.all([
    prisma.testingRun.findFirst({ orderBy: { startedAt: "desc" } }),
    prisma.testingRun.findFirst({ where: { status: "complete" }, orderBy: { startedAt: "desc" } }),
  ]);
  return { last, complete };
}

// ---- Once a day -----------------------------------------------------------------------

// The nightly job (vercel.json) runs at 9:00 UTC, which is 4 AM Eastern (5 AM in summer).
const DAILY_AT = "04:00";

/** Whether the daily copy should start, or carry on: there has been none since the last 4 AM, however recent the one before it. */
export async function dailyCopyDue(now = new Date()): Promise<boolean> {
  const { daily } = await getSetting("testing.jobber");
  if (!daily || !(await jobberConnection())) return false;
  const { last } = await lastRuns();
  if (!last || last.status === "running") return true;
  // A failed one isn't tried over and over; it's in the list of errors.
  const today = businessDateString(now);
  const at = businessTimeToDate(today, DAILY_AT);
  const since = at <= now ? at : businessTimeToDate(addCalendarDays(today, -1), DAILY_AT);
  return (last.finishedAt ?? last.startedAt) < since;
}

/** Asks the server to do the next part in a request of its own; one is too short for a whole copy. */
export async function continueInBackground(origin: string, runId?: string): Promise<void> {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const secret = process.env.CRON_SECRET;
  const sent = fetch(`${host ? `https://${host}` : origin}/api/cron/testing-copy${runId ? `?run=${runId}` : ""}`, {
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
    cache: "no-store",
  }).then((res) => {
    if (!res.ok) console.error("The daily copy couldn't carry on:", res.status);
  }).catch((err) => console.error("The daily copy couldn't carry on:", err));
  await Promise.race([sent, new Promise((resolve) => setTimeout(resolve, 2000))]);
}
