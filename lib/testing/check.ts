// Compares everything copied with Jobber and keeps the list on the Testing
// page. Server-only. The comparing itself is in compare.ts and findings.ts.

import type { TestingFinding, TestingLink } from "@prisma/client";
import { prisma } from "../prisma";
import { money } from "../money";
import { getItemSyncSummary, getSetting } from "../settings";
import { formatDate, formatDateTime } from "../time";
import { invoiceBalance, invoiceDisplayStatus } from "../invoices";
import { formatHoursMinutes, workedMinutes } from "../hours";
import { countedLines, totalsFor } from "../totals";
import { visitStart } from "../visits";
import { invoiceStatusLabel } from "../work-status";
import { getPaymentSyncSummary } from "../qbo-payments";
import { compareHours, compareInvoice, compareJobStatus, compareTotals, compareVisitStatus, GAPS, partsOfRate, type Difference } from "./compare";
import { nextFinding } from "./findings";
import { mapVisitTimes, roundedLines, type JobberInvoice, type JobberJob, type JobberPricing, type JobberQuote, type JobberTime, type JobberVisit } from "./map";

export const APP_AUTHOR = "Stone Systems";
export const CANT_COPY = "Can't be copied";
const DELETED = "Deleted in Jobber";

type Row = { kind: string; externalId: string; label: string; difference: Difference };
const keyOf = (r: { kind: string; externalId: string; field: string }) => `${r.kind}|${r.externalId}|${r.field}`;

type Taxed = Pick<JobberPricing, "property" | "taxDetails">;
const propertyParts = (p: Taxed) => (p.property?.taxRate?.components ?? []).map((c) => c.tax);

/** Finds the parts of a record's tax rate; for one without a property, from others with the same tax. */
function taxPartsFrom(records: Taxed[]) {
  const nameOf = (p: Taxed) => `${p.taxDetails?.totalTaxRate.name}|${p.taxDetails?.totalTaxRate.tax}`;
  const known = new Map<string, number[]>();
  const partsOf = (p: Taxed) => partsOfRate(p.taxDetails?.totalTaxRate.tax ?? 0, propertyParts(p), known.get(nameOf(p)));
  for (const record of records) {
    const parts = partsOf(record);
    if (parts.length) known.set(nameOf(record), parts);
  }
  return partsOf;
}

const theirQuote = ({ amounts: a }: JobberQuote) => ({ subtotal: a.subtotal, discount: a.discountAmount, tax: a.taxAmount, total: a.total });
const theirInvoice = ({ amounts: a }: JobberInvoice) => ({ subtotal: a.subtotal, discount: a.discountAmount, tax: a.taxAmount, total: a.total });
/** An invoice has its own tax rate, where a quote and a job have their property's. */
const invoiceTax = (invoice: JobberInvoice): Taxed => ({ taxDetails: invoice.taxDetails, property: { id: "", taxRate: invoice.taxRate } });
const theirJob = (job: JobberJob) => ({ tax: job.taxDetails?.totalTaxAmount ?? 0, total: job.total });

const NAMES: Record<string, string> = { user: "Team member", customer: "Customer", property: "Property", request: "Request", expense: "Expense" };

/** "Quote #1505" */
export function labelFor(kind: string, data: unknown): string {
  const d = data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (kind === "quote") return `Quote #${d.quoteNumber}`;
  if (kind === "job") return `Job #${d.jobNumber}`;
  if (kind === "visit") return `Visit, job #${d.job.jobNumber}${d.startAt ? `, ${formatDate(new Date(d.startAt))}` : ""}`;
  if (kind === "invoice") return `Invoice #${d.invoiceNumber}`;
  if (kind === "time") return `Hours: ${d.user?.name.full ?? "nobody"}, ${formatDate(new Date(d.startAt))}${d.job ? `, job #${d.job.jobNumber}` : ""}`;
  const name = kind === "user" ? d.name.full : (d.name ?? d.title ?? d.contactName ?? d.address?.street1);
  return `${NAMES[kind] ?? kind}${name ? `: ${name}` : ""}`;
}

const decimals = (lines: JobberQuote["lineItems"]["nodes"], ofQuantity?: number): Difference[] => {
  const rounded = roundedLines(lines, ofQuantity);
  return rounded.length ? [{ field: "Decimals", theirs: rounded.join("; ").slice(0, 300), ours: "Rounded", gap: GAPS.decimals }] : [];
};

/** Every difference there is now, for the kinds that are compared. */
async function differences(kinds: string[]): Promise<Row[]> {
  const links = await prisma.testingLink.findMany();
  const rows: Row[] = [];
  const add = (link: TestingLink, found: Difference[]) => {
    for (const difference of found) rows.push({ kind: link.kind, externalId: link.externalId, label: labelFor(link.kind, link.data), difference });
  };
  for (const link of links) {
    if (link.removedAt) {
      if (link.localId) add(link, [{ field: DELETED, theirs: "Deleted", ours: "Still here" }]);
    } else if (link.problem) add(link, [{ field: CANT_COPY, theirs: "In Jobber", ours: link.problem }]);
  }
  const live = links.filter((l) => l.localId && !l.removedAt && !l.problem && kinds.includes(l.kind));
  const taxParts = taxPartsFrom([
    ...live.filter((l) => l.kind === "quote" || l.kind === "job").map((l) => l.data as unknown as Taxed),
    ...live.filter((l) => l.kind === "invoice").map((l) => invoiceTax(l.data as unknown as JobberInvoice)),
  ]);
  const of = (kind: string) => new Map(live.filter((l) => l.kind === kind).map((l) => [l.localId!, l]));

  if (kinds.includes("quote")) {
    const byId = of("quote");
    for (const quote of await prisma.quote.findMany({ where: { id: { in: [...byId.keys()] } }, include: { lineItems: true } })) {
      const link = byId.get(quote.id)!;
      const theirs = link.data as unknown as JobberQuote;
      add(link, [...compareTotals(countedLines(quote.lineItems), quote, theirQuote(theirs), taxParts(theirs)), ...decimals(theirs.lineItems.nodes)]);
    }
  }
  if (kinds.includes("job")) {
    const byId = of("job");
    const jobs = await prisma.job.findMany({ where: { id: { in: [...byId.keys()] } }, include: { lineItems: true, appointments: true } });
    for (const job of jobs) {
      const link = byId.get(job.id)!;
      const theirs = link.data as unknown as JobberJob;
      add(link, [
        ...compareTotals(job.lineItems, job, theirJob(theirs), taxParts(theirs)),
        ...compareJobStatus(job, theirs.jobStatus),
        ...decimals(theirs.lineItems.nodes),
      ]);
    }
  }
  if (kinds.includes("visit")) {
    const byId = of("visit");
    for (const visit of await prisma.appointment.findMany({ where: { id: { in: [...byId.keys()] } } })) {
      const link = byId.get(visit.id)!;
      add(link, compareVisitStatus(visit, (link.data as unknown as JobberVisit).visitStatus));
    }
  }
  if (kinds.includes("invoice")) {
    const byId = of("invoice");
    for (const invoice of await prisma.invoice.findMany({ where: { id: { in: [...byId.keys()] } }, include: { lineItems: true, payments: true } })) {
      const link = byId.get(invoice.id)!;
      const theirs = link.data as unknown as JobberInvoice;
      add(link, [
        ...compareTotals(invoice.lineItems, invoice, theirInvoice(theirs), taxParts(invoiceTax(theirs))),
        ...compareInvoice(invoice, theirs),
        ...decimals(theirs.lineItems.nodes, 4),
      ]);
    }
  }
  if (kinds.includes("time")) {
    const byId = of("time");
    for (const entry of await prisma.timeEntry.findMany({ where: { id: { in: [...byId.keys()] } } })) {
      const link = byId.get(entry.id)!;
      const theirs = link.data as unknown as JobberTime;
      if (!theirs.ticking) add(link, compareHours(entry, theirs.finalDuration));
    }
  }
  return [...rows, ...(await quickBooksErrors())];
}

/** What QuickBooks refused, so it's in the same list. */
async function quickBooksErrors(): Promise<Row[]> {
  const [invoices, payments, items] = await Promise.all([
    prisma.invoice.findMany({ where: { qboSyncError: { not: null } }, select: { id: true, number: true, qboSyncError: true } }),
    getPaymentSyncSummary(),
    getItemSyncSummary(),
  ]);
  const row = (externalId: string, label: string, message: string): Row => ({
    kind: "error", externalId, label, difference: { field: "QuickBooks", theirs: "", ours: message.slice(0, 500) },
  });
  return [
    ...invoices.map((i) => row(`invoice:${i.id}`, `Invoice #${i.number}`, i.qboSyncError!)),
    ...(payments && !payments.ok ? [row("payments", "Payments from QuickBooks", payments.message ?? "The last sync failed.")] : []),
    ...(items && !items.ok ? [row("items", "Items from QuickBooks", items.message ?? "The last sync failed.")] : []),
  ];
}

/** Brings the list up to date. Only after everything was read from Jobber. */
export async function compareEverything(): Promise<void> {
  const { kinds } = await getSetting("testing.jobber");
  const [found, existing] = await Promise.all([differences(kinds), prisma.testingFinding.findMany({ where: { kind: { not: "report" } } })]);
  const before = new Map(existing.map((f) => [keyOf(f), f]));
  const now = new Date();
  const seen = new Set<string>();

  const apply = async (finding: TestingFinding | null, row: Row | null) => {
    const change = nextFinding(finding, row?.difference ?? null, true);
    if (!change) return;
    const { note, ...fields } = change;
    const notes = note ? { create: { author: APP_AUTHOR, body: note } } : undefined;
    if (finding) await prisma.testingFinding.update({ where: { id: finding.id }, data: { ...fields, label: row?.label ?? finding.label, notes } });
    else await prisma.testingFinding.create({ data: { kind: row!.kind, externalId: row!.externalId, field: row!.difference.field, label: row!.label, ...fields, notes } });
  };

  for (const row of found) {
    const key = keyOf({ ...row, field: row.difference.field });
    seen.add(key);
    await apply(before.get(key) ?? null, row);
  }
  const compared = (f: TestingFinding) =>
    f.kind === "error" ? f.field === "QuickBooks" : kinds.includes(f.kind) || f.field === CANT_COPY || f.field === DELETED;
  for (const finding of existing) if (!seen.has(keyOf(finding)) && compared(finding)) await apply(finding, null);
  const still = existing.filter((f) => seen.has(keyOf(f))).map((f) => f.id);
  await prisma.testingFinding.updateMany({ where: { id: { in: still } }, data: { lastSeen: now } });
}

// ---- Errors -------------------------------------------------------------------

/** Lists something that went wrong; the same problem again is the same row. */
export async function reportProblem(id: string, label: string, message: string): Promise<void> {
  const where = { kind_externalId_field: { kind: "error", externalId: id, field: "Error" } };
  const existing = await prisma.testingFinding.findUnique({ where });
  const change = nextFinding(existing, { field: "Error", theirs: "", ours: message }, false);
  if (existing) await prisma.testingFinding.update({ where, data: { lastSeen: new Date() } });
  if (!change) return;
  const { note, ...fields } = change;
  const notes = note ? { create: { author: APP_AUTHOR, body: note } } : undefined;
  if (existing) await prisma.testingFinding.update({ where, data: { ...fields, notes } });
  else await prisma.testingFinding.create({ data: { kind: "error", externalId: id, field: "Error", label, ...fields } });
}

export async function settleError(id: string): Promise<void> {
  const finding = await prisma.testingFinding.findUnique({ where: { kind_externalId_field: { kind: "error", externalId: id, field: "Error" } } });
  if (!finding || finding.status === "fixed") return;
  await prisma.testingFinding.update({
    where: { id: finding.id },
    data: { status: "fixed", notes: { create: { author: APP_AUTHOR, body: "It worked this time." } } },
  });
}

// ---- One record, side by side ---------------------------------------------------

export type SideBySide = { ourHref: string | null; jobberHref: string | null; rows: { what: string; theirs: string; ours: string }[] };

const HREFS: Record<string, (id: string) => string> = {
  user: () => "/users", customer: (id) => `/customers/${id}`, request: (id) => `/service-requests/${id}`,
  quote: (id) => `/quotes/${id}`, job: (id) => `/jobs/${id}`, invoice: (id) => `/invoices/${id}`, time: (id) => `/time/${id}`, expense: (id) => `/expenses/${id}`,
};

export async function sideBySide(kind: string, externalId: string): Promise<SideBySide> {
  const link = await prisma.testingLink.findUnique({ where: { kind_externalId: { kind, externalId } } });
  if (!link) {
    const invoiceId = externalId.startsWith("invoice:") ? externalId.slice(8) : null;
    return { ourHref: invoiceId && `/invoices/${invoiceId}`, jobberHref: null, rows: [] };
  }
  const data = link.data as Record<string, unknown>;
  const result: SideBySide = {
    ourHref: link.localId && HREFS[kind] ? HREFS[kind]!(link.localId) : null,
    jobberHref: typeof data.jobberWebUri === "string" ? data.jobberWebUri : null,
    rows: [],
  };
  const amounts = (theirs: { subtotal?: number; discount?: number; tax?: number; total?: number }, ours: ReturnType<typeof totalsFor>) =>
    (["subtotal", "discount", "tax", "total"] as const).map((key) => ({
      what: key[0]!.toUpperCase() + key.slice(1),
      theirs: theirs[key] === undefined ? "Not given" : money(theirs[key]!),
      ours: money(ours[key]),
    }));
  if (kind === "quote" && link.localId) {
    const quote = await prisma.quote.findUnique({ where: { id: link.localId }, include: { lineItems: true } });
    if (quote) result.rows = amounts(theirQuote(data as unknown as JobberQuote), totalsFor(countedLines(quote.lineItems), quote));
  }
  if (kind === "job" && link.localId) {
    const job = await prisma.job.findUnique({ where: { id: link.localId }, include: { lineItems: true } });
    if (job) result.rows = amounts(theirJob(data as unknown as JobberJob), totalsFor(job.lineItems, job));
  }
  if (kind === "invoice" && link.localId) {
    const invoice = await prisma.invoice.findUnique({ where: { id: link.localId }, include: { lineItems: true, payments: true } });
    const theirs = data as unknown as JobberInvoice;
    if (invoice) {
      result.rows = [
        ...amounts(theirInvoice(theirs), totalsFor(invoice.lineItems, invoice)),
        { what: "Balance", theirs: money(theirs.amounts.invoiceBalance), ours: money(invoiceBalance(invoice)) },
        { what: "Status", theirs: theirs.invoiceStatus.replaceAll("_", " "), ours: invoiceStatusLabel(invoiceDisplayStatus(invoice)) },
      ];
    }
  }
  if (kind === "time" && link.localId) {
    const entry = await prisma.timeEntry.findUnique({ where: { id: link.localId } });
    const theirs = data as unknown as JobberTime;
    const at = (value: Date | string | null) => (value ? formatDateTime(new Date(value)) : "Not given");
    if (entry) {
      result.rows = [
        { what: "Start", theirs: at(theirs.startAt), ours: at(entry.clockIn) },
        { what: "End", theirs: at(theirs.endAt), ours: at(entry.clockOut) },
        { what: "Hours", theirs: formatHoursMinutes(Math.round(theirs.finalDuration / 60)), ours: formatHoursMinutes(workedMinutes(entry)) },
      ];
    }
  }
  if (kind === "visit") {
    const visit = link.localId ? await prisma.appointment.findUnique({ where: { id: link.localId } }) : null;
    const theirs = data as unknown as JobberVisit;
    const job = await prisma.testingLink.findUnique({ where: { kind_externalId: { kind: "job", externalId: theirs.job.id } } });
    result.jobberHref = ((job?.data as { jobberWebUri?: string } | undefined)?.jobberWebUri) ?? null;
    if (visit) {
      result.ourHref = `/jobs/${visit.jobId}`;
      const start = visitStart(mapVisitTimes(theirs));
      result.rows = [{ what: "Start", theirs: start, ours: visitStart(visit) }];
    }
  }
  return result;
}

/** For "Copied from Jobber" on a record's own page. */
export async function copiedFrom(kind: "customer" | "quote" | "job" | "request" | "invoice", localId: string): Promise<{ href: string | null } | null> {
  const link = await prisma.testingLink.findFirst({ where: { kind, localId }, select: { data: true } });
  return link && { href: ((link.data as { jobberWebUri?: string }).jobberWebUri) ?? null };
}
