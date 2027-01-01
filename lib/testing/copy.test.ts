// The copy itself, against a stand-in for Jobber. Needs an empty database of
// its own: TEST_DATABASE_URL (never a real one). Skipped without it.

import assert from "node:assert/strict";
import { before, test } from "node:test";
import { reminderIsOpen } from "../recurring-billing";
import { totalsFor } from "../totals";
import { jobListStatus } from "../work-status";

const url = process.env.TEST_DATABASE_URL;
if (url) {
  process.env.DATABASE_URL = url;
  process.env.SESSION_SECRET ??= "only-for-this-test-only-for-this-test";
  Object.assign(process.env, { JOBBER_CLIENT_ID: "id", JOBBER_CLIENT_SECRET: "secret", JOBBER_REDIRECT_URI: "http://localhost/cb" });
  Object.assign(process.env, { QBO_CLIENT_ID: "id", QBO_CLIENT_SECRET: "secret", QBO_REDIRECT_URI: "http://localhost/qbo", QBO_ENVIRONMENT: "sandbox" });
  Object.assign(process.env, { QBO_LIVE_CLIENT_ID: "id", QBO_LIVE_CLIENT_SECRET: "secret", QBO_LIVE_REDIRECT_URI: "http://localhost/real" });
}
const it = (name: string, fn: () => Promise<void>) => test(name, { skip: !url }, fn);

const at = "2026-12-01T15:00:00Z";
const lines = (...prices: number[]) => ({ nodes: prices.map((unitPrice, i) => ({ name: `Item ${i + 1}`, description: "", quantity: 1, unitPrice, unitCost: null, taxable: false, optional: false })) });
const person = (id: string, email: string) => ({ id, name: { full: `Person ${id}` }, email: { raw: email }, phone: null, status: "ACTIVATED" });
const visit = (id: string, team: string[]) => ({
  id, allDay: false, startAt: "2026-12-02T14:00:00Z", endAt: "2026-12-02T16:00:00Z", isComplete: true, visitStatus: "COMPLETED", instructions: null, createdAt: at,
  job: { id: "J1", jobNumber: 7 }, assignedUsers: { nodes: team.map((t) => ({ id: t })) },
});

const jobber: Record<string, any[]> = { // eslint-disable-line @typescript-eslint/no-explicit-any
  users: [person("U1", "OWNER@example.com"), person("U2", "new@example.com")],
  clients: ["C1", "C2", "C3"].map((id) => ({ id, name: `Customer ${id}`, phone: null, email: null, createdAt: at, jobberWebUri: "https://example.com", billingAddress: null, isArchived: id === "C3", contacts: { nodes: [] } })),
  properties: [{ id: "P1", name: null, jobberWebUri: "", client: { id: "C1" }, address: { street1: "1 Main St" }, taxRate: { id: "TR1", name: "NC", tax: 7.25, default: true, components: [{ tax: 4.75 }, { tax: 2 }, { tax: 0.5 }] } }],
  requests: [{ id: "R1", title: "Camera", requestStatus: "converted", source: "", createdAt: at, jobberWebUri: "", client: { id: "C1" }, property: { id: "P1" }, contactName: null, email: null, phone: null,
    assessment: { id: "A1", allDay: false, startAt: "2026-12-07T14:00:00Z", endAt: "2026-12-07T15:30:00Z", instructions: "Check the door", isComplete: true, completedAt: "2026-12-08T19:34:02Z", assignedUsers: { nodes: [{ id: "U2" }] } } }],
  quotes: [{
    id: "Q1", quoteNumber: "5", title: null, message: null, quoteStatus: "converted", sentAt: null, createdAt: at, jobberWebUri: "", client: { id: "C1" }, request: { id: "R1" }, salesperson: { id: "U2" },
    amounts: { subtotal: 30, discountAmount: 0, taxAmount: 0, total: 30, depositAmount: 0 }, discount: null, taxDetails: null, property: { id: "P1", taxRate: null }, lineItems: { nodes: [...lines(10, 20).nodes, { ...lines(5).nodes[0], optional: true, recommended: false }] },
  }],
  jobs: [{
    id: "J1", jobNumber: 7, title: "Job", instructions: null, jobStatus: "archived", jobType: "ONE_OFF", billingType: "", startAt: at, endAt: at, completedAt: at, createdAt: at, jobberWebUri: "",
    total: 30, client: { id: "C1" }, quote: { id: "Q1" }, request: { id: "R1" }, taxDetails: null, property: { id: "P1", taxRate: null }, lineItems: lines(10, 20),
  }],
  visits: [visit("V1", ["U1", "U2"]), visit("V2", []), { ...visit("V3", ["U2"]), allDay: true, startAt: null, endAt: null, isComplete: false, visitStatus: "UNSCHEDULED", instructions: "Bring a ladder" }],
};

const J1 = { id: "J1", jobNumber: 7 };
const J2 = { id: "J2", jobNumber: 8 };
jobber.jobs!.push({ ...jobber.jobs![0], ...J2, title: "Second job", quote: null, request: null });
const invoice = (id: string, invoiceNumber: string, over = {}) => ({
  id, invoiceNumber, subject: "Cameras", message: null, invoiceStatus: "past_due", issuedDate: at, dueDate: "2026-12-16T05:00:00Z", createdAt: at, jobberWebUri: "https://example.com/i",
  client: { id: "C1" }, properties: { nodes: [{ id: "P1" }] }, taxRate: null, jobs: { nodes: [] }, archivedJobs: { nodes: [J1] }, discount: null, taxDetails: null, lineItems: lines(10, 20), paymentRecords: { nodes: [] },
  amounts: { subtotal: 30, discountAmount: 0, taxAmount: 0, total: 30, invoiceBalance: 30 }, ...over,
});
const payment = (id: string, amount: number) => ({ id, amount, entryDate: at, adjustmentType: "PAYMENT" });
const time = (id: string, over = {}) => ({
  id, startAt: at, endAt: "2026-12-01T16:30:00Z", finalDuration: 5400, ticking: false, label: null, timeSheetCategory: null, note: null, labourRate: 20, approved: true, createdAt: at,
  user: { id: "U2", name: { full: "new@example.com" } }, approvedBy: { id: "U1" }, job: J1, ...over,
});
Object.assign(jobber, {
  invoices: [
    invoice("I1", "31"),
    invoice("I2", "32", { invoiceStatus: "paid", amounts: { subtotal: 30, discountAmount: 0, taxAmount: 0, total: 30, invoiceBalance: 0 }, paymentRecords: { nodes: [payment("M1", 10), payment("M2", 20)] } }),
    invoice("I3", "32"), // Jobber lets two have the same number
    // For two jobs, with a tax that isn't quite what the rate makes of it (2.18).
    invoice("I4", "34", { jobs: { nodes: [J2] }, taxDetails: { totalTaxAmount: 2.1, totalTaxRate: { name: "NC", tax: 7.25 } }, amounts: { subtotal: 30, discountAmount: 0, taxAmount: 2.1, total: 32.1, invoiceBalance: 32.1 } }),
    invoice("I5", "35", { archivedJobs: { nodes: [] }, properties: { nodes: [] } }), // for no job at all
    invoice("I6", "36", { invoiceStatus: "paid" }), // marked as paid, without a payment
  ],
  timeSheetEntries: [time("T1"), time("T2", { job: null, timeSheetCategory: "DRIVING", approved: false, approvedBy: null }), time("T3", { ticking: true, endAt: null, finalDuration: 0 })],
  expenses: [{ id: "E1", title: "Cable", description: null, date: "2026-12-02T05:00:00Z", total: 12.5, createdAt: at, enteredBy: { id: "U2" }, reimbursableTo: null, linkedJob: J1 }],
});

/** What was sent to QuickBooks: "POST /invoice". */
const toQuickBooks: string[] = [];
/** The real QuickBooks: what it holds, and every request to it. */
const real = { Invoice: [] as object[], Payment: [] as object[], PaymentMethod: [{ Id: "2", Name: "Check" }], down: false, requests: [] as string[] };
let failOn: string | null = null;
let tokenRequests = 0;
let noSuchField: string | null = null;
/** Records Jobber left out of a list while it still has them; and whether it can answer about one record. */
const leftOut = new Set<string>();
let oneFails: string | null = null;
function oneRecord(root: string, id: string) {
  if (oneFails) return json({ errors: [{ message: oneFails }] });
  const lists: Record<string, string> = { property: "properties", timeSheetEntry: "timeSheetEntries" };
  const has = leftOut.has(id) || jobber[lists[root] ?? `${root}s`]!.some((r) => r.id === id);
  return json({ data: { [root]: has ? { id } : null } });
}
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

async function load() {
  const [copy, { prisma }, { encryptToken }] = await Promise.all([import("./copy"), import("../prisma"), import("../qbo")]);
  return { ...copy, prisma, encryptToken };
}
const soon = () => new Date(Date.now() + 60_000);

async function copyAll() {
  const { startCopy, continueCopy } = await load();
  return continueCopy((await startCopy()).runId, soon());
}
async function totals() {
  const { prisma } = await load();
  return Promise.all([prisma.user.count(), prisma.customer.count(), prisma.property.count(), prisma.serviceRequest.count(), prisma.quoteLineItem.count(), prisma.job.count(), prisma.jobLineItem.count(), prisma.appointment.count(), prisma.appointmentMember.count(), prisma.testingLink.count(), prisma.invoice.count(), prisma.invoiceLineItem.count(), prisma.payment.count(), prisma.timeEntry.count(), prisma.expense.count()]);
}

before(async () => {
  if (!url) return;
  const { prisma, encryptToken } = await load();
  assert.equal(await prisma.customer.count(), 0, "TEST_DATABASE_URL must be an empty database");
  globalThis.fetch = (async (target: string, init: RequestInit) => {
    if (String(target).endsWith("/oauth/token")) {
      tokenRequests++;
      await new Promise((r) => setTimeout(r, 50));
      return json({ access_token: "fresh", refresh_token: `next-${tokenRequests}`, expires_in: 3600 });
    }
    if (String(target).startsWith("https://quickbooks.api.intuit.com/")) {
      const query = new URL(String(target)).searchParams.get("query")!;
      real.requests.push(`${init.method} ${query.split(" ")[0]}`);
      if (real.down) return new Response("{}", { status: 500 });
      const entity = /FROM (\w+)/.exec(query)![1] as "Invoice";
      return json({ QueryResponse: { [entity]: real[entity] } });
    }
    const qbo = /quickbooks\.api\.intuit\.com\/v3\/company\/\w+(\/\w+)/.exec(String(target));
    if (qbo) {
      const method = init.method ?? "GET";
      toQuickBooks.push(`${method} ${qbo[1]}`);
      if (qbo[1] === "/query") return json({ QueryResponse: { Item: [{ Id: "1", Name: "Services", Type: "Service" }] } });
      return json({ Customer: { Id: "9", DisplayName: "Customer C1" }, Invoice: { Id: "50", SyncToken: "0" }, Payment: { Id: "60" } });
    }
    const { query, variables } = JSON.parse(String(init.body));
    const one = /\{ (\w+)\(id: \$id/.exec(query)?.[1];
    if (one) return oneRecord(one, variables.id);
    const root = /\{ (\w+)\(first/.exec(query)![1]!;
    if (noSuchField && query.includes(noSuchField)) return json({ errors: [{ message: `Field '${noSuchField}' doesn't exist on type 'Assessment'` }] });
    if (failOn === root && variables.after) return json({ errors: [{ message: "Out of order" }] });
    // Two at a time, so there are several pages.
    const start = Number(variables.after ?? 0);
    const all = jobber[root]!;
    return json({ data: { [root]: { nodes: all.slice(start, start + 2), pageInfo: { hasNextPage: start + 2 < all.length, endCursor: String(start + 2) } } } });
  }) as typeof fetch;

  await prisma.testingConnection.create({ data: { system: "jobber", accessTokenEnc: encryptToken("old"), refreshTokenEnc: encryptToken("old"), accessTokenExpiresAt: new Date(0) } });
  const depot = await prisma.depot.create({ data: { name: "Main" } });
  const admin = await prisma.role.create({ data: { name: "Admin", permissions: {} } });
  await prisma.role.create({ data: { name: "Field Tech", permissions: {} } });
  const owner = await prisma.user.create({ data: { fullName: "Owner", email: "owner@example.com", passwordHash: "kept", isAdmin: true, roleId: admin.id, depotId: depot.id } });
  // A record made while testing that already uses Jobber's number.
  const customer = await prisma.customer.create({ data: { name: "Test customer" } });
  const property = await prisma.property.create({ data: { customerId: customer.id } });
  await prisma.job.create({ data: { number: 7, title: "Test job", customerId: customer.id, propertyId: property.id } });
  assert.ok(owner);
});

it("two at once ask for one new token", async () => {
  const { jobberRead } = await import("./jobber");
  const query = "query { users(first: 1) { nodes { id } } }";
  await Promise.all([jobberRead(query), jobberRead(query)]);
  assert.equal(tokenRequests, 1);
});

it("a copy that stops keeps its place, and marks nothing as gone or fixed", async () => {
  const { prisma } = await load();
  await prisma.testingFinding.create({ data: { kind: "job", externalId: "J9", field: "Total", label: "Job #9" } });
  failOn = "clients";
  assert.equal((await copyAll()).state, "failed");
  assert.equal(await prisma.testingLink.count({ where: { kind: "customer" } }), 2);
  assert.equal((await prisma.testingFinding.findFirstOrThrow({ where: { kind: "job" } })).status, "new");
  assert.equal(await prisma.testingFinding.count({ where: { kind: "error", status: "new" } }), 1);
  failOn = null;
  const done = await copyAll();
  assert.equal(done.state, "complete");
  assert.equal(done.counts.customer, 3, "carried on instead of starting again");
  assert.equal(await prisma.testingRun.count(), 1);
  assert.equal(await prisma.testingFinding.count({ where: { status: { not: "fixed" }, kind: { not: "invoice" } } }), 0);
});

it("everything arrives, linked together", async () => {
  const { prisma } = await load();
  const job = await prisma.job.findUniqueOrThrow({ where: { number: 7 }, include: { quotes: true, serviceRequest: true, appointments: { include: { team: true } }, customer: true, lineItems: { orderBy: { createdAt: "asc" } } } });
  assert.equal(job.title, "Job");
  assert.equal(job.customer.name, "Customer C1");
  assert.deepEqual([job.quotes[0]?.number, Number(job.quotes[0]?.total)], [5, 30], "a line the customer left out doesn't count");
  assert.equal(job.serviceRequest?.title, "Camera");
  assert.deepEqual(job.lineItems.map((l) => l.description), ["Item 1", "Item 2"]);
  assert.deepEqual(job.appointments.map((v) => v.team.length).sort(), [0, 1, 2]);
  const undated = job.appointments.find((v) => !v.startTime);
  assert.deepEqual([undated?.endTime, undated?.instructions, undated?.team.length], [null, "Bring a ladder", 1]);
  assert.ok(await prisma.job.findUnique({ where: { number: 90_007 } }), "the test job moved to another number");
});

it("a request brings its assessment, also when Jobber doesn't say who's on it", async () => {
  const { prisma } = await load();
  const find = () => prisma.assessment.findFirstOrThrow({ include: { team: true, request: true } });
  const assessment = await find();
  assert.deepEqual(
    [assessment.request.title, assessment.startTime?.toISOString(), assessment.completedAt?.toISOString(), assessment.instructions, assessment.team.length],
    ["Camera", "2026-12-07T14:00:00.000Z", "2026-12-08T19:34:02.000Z", "Check the door", 1],
  );

  const copied = jobber.requests![0].assessment;
  const { assignedUsers: _, ...without } = copied;
  jobber.requests![0].assessment = { ...without, instructions: "Changed" };
  noSuchField = "contactName email phone client { id } property { id }\n  assessment { id allDay startAt endAt instructions isComplete completedAt assignedUsers";
  assert.equal((await copyAll()).state, "complete");
  const second = await find();
  assert.deepEqual([second.id, second.instructions, second.team.length], [assessment.id, "Changed", 1], "the team stays");
  const problem = () => prisma.testingFinding.findFirstOrThrow({ where: { kind: "error", externalId: "fields: requests" } });
  assert.equal((await problem()).status, "new");

  noSuchField = null;
  jobber.requests![0].assessment = null;
  await copyAll();
  assert.equal(await prisma.assessment.count(), 0);
  assert.equal((await problem()).status, "fixed");
  jobber.requests![0].assessment = copied;
  await copyAll();
  assert.equal(await prisma.assessment.count(), 1);
});

it("a recurring job brings its schedule, and today's date in its hours isn't a change", async () => {
  const { prisma } = await load();
  const theirs = jobber.jobs!.find((j) => j.id === "J2");
  const schedule = (today: string, calendarRule = "FREQ=WEEKLY;BYDAY=WE") => ({
    startDate: "2026-12-02T05:00:00Z", startTime: `${today}T14:00:00Z`, endDate: "2026-12-24T04:59:59Z", endTime: `${today}T16:00:00Z`, recurrenceSchedule: { calendarRule },
  });
  const find = () => prisma.job.findFirstOrThrow({ where: { number: 8 } });
  Object.assign(theirs, { jobType: "RECURRING", visitSchedule: schedule("2026-12-30") });
  await copyAll();
  const saved = { start: "2026-12-02", last: "2026-12-23", times: { start: "09:00", end: "11:00" }, repeat: { every: 1, unit: "week", weekdays: [3] } };
  const first = await find();
  assert.deepEqual([first.type, first.visitSchedule], ["recurring", saved]);
  theirs.visitSchedule = schedule("2026-12-31");
  await copyAll();
  assert.equal(+(await find()).updatedAt, +first.updatedAt, "nothing to save");
  theirs.visitSchedule = schedule("2026-12-31", "FREQ=DAILY");
  await copyAll();
  assert.deepEqual((await find()).visitSchedule, { ...saved, repeat: { every: 1, unit: "day", weekdays: [] } });
  Object.assign(theirs, { jobType: "ONE_OFF", visitSchedule: null });
  await copyAll();
  assert.equal((await find()).visitSchedule, null);
});

it("a recurring job brings its billing, its invoiced visits and whether it requires invoicing", async () => {
  const { prisma } = await load();
  const theirs = jobber.jobs!.find((j) => j.id === "J2");
  const before = { ...theirs };
  const invoiceSchedule = (billingFrequency: string, calendarRule?: string) => ({ billingFrequency, recurrenceSchedule: calendarRule ? { calendarRule } : null });
  const find = () => prisma.job.findFirstOrThrow({ where: { number: 8 }, include: { appointments: { include: { invoices: true } }, invoiceReminders: true } });
  Object.assign(theirs, { jobType: "RECURRING", billingType: "VISIT_BASED", jobStatus: "requires_invoicing", completedAt: null, invoiceSchedule: invoiceSchedule("PERIODIC", "FREQ=MONTHLY;BYMONTHDAY=-1") });
  jobber.visits!.push({ ...visit("V4", []), job: J2, invoice: { id: "I4" } }, { ...visit("V5", []), job: J2, invoice: null });
  await copyAll();
  const first = await find();
  assert.deepEqual(first.billing, { type: "visit", frequency: "month_end", repeat: null });
  assert.deepEqual(first.appointments.map((v) => v.invoices.map((i) => i.number)).sort(), [[], [34]]);
  assert.equal(jobListStatus(first), "requires_invoicing");
  await copyAll();
  assert.equal((await find()).invoiceReminders.length, first.invoiceReminders.length, "the same again");

  // Invoiced in Jobber since; and billed another way.
  Object.assign(theirs, { jobStatus: "late", billingType: "FIXED_PRICE", invoiceSchedule: invoiceSchedule("AFTER_EACH_VISIT") });
  jobber.visits!.at(-1).invoice = { id: "I4" };
  await copyAll();
  const second = await find();
  assert.deepEqual(second.billing, { type: "fixed", frequency: "visit", repeat: null });
  assert.deepEqual(second.appointments.map((v) => v.invoices.length), [1, 1]);
  assert.ok(!second.invoiceReminders.some(reminderIsOpen as never));

  // Finished, with something left to invoice.
  Object.assign(theirs, { jobStatus: "requires_invoicing", completedAt: at });
  await copyAll();
  assert.equal(jobListStatus({ ...(await find()) }), "requires_invoicing");

  jobber.visits!.splice(-2);
  Object.assign(theirs, before);
  delete theirs.invoiceSchedule;
  await copyAll();
  await prisma.testingLink.deleteMany({ where: { kind: "visit", externalId: { in: ["V4", "V5"] } } });
  await prisma.appointment.deleteMany({ where: { job: { number: 8 } } });
});

it("an existing user is left alone; a new one can't sign in", async () => {
  const { prisma } = await load();
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@example.com" }, include: { role: true } });
  assert.deepEqual([owner.fullName, owner.passwordHash, owner.role.name], ["Owner", "kept", "Admin"]);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { email: "new@example.com" } })).passwordHash, null);
  assert.equal(await prisma.user.count(), 2);
});

it("copying again changes nothing", async () => {
  const first = await totals();
  assert.equal((await copyAll()).state, "complete");
  assert.deepEqual(await totals(), first);
});

it("changed lines keep their ids", async () => {
  const { prisma } = await load();
  const mine = { job: { number: 7 } };
  const [first] = await prisma.jobLineItem.findMany({ where: mine, orderBy: { createdAt: "asc" } });
  jobber.jobs![0] = { ...jobber.jobs![0], total: 15, lineItems: lines(15) };
  await copyAll();
  const after = await prisma.jobLineItem.findMany({ where: mine });
  assert.deepEqual(after.map((l) => [l.id, Number(l.unitPrice)]), [[first!.id, 15]]);
});

const deletedRow = async (kind: string, externalId: string) => {
  const { prisma } = await load();
  return prisma.testingFinding.findUnique({ where: { kind_externalId_field: { kind, externalId, field: "Deleted in Jobber" } }, include: { notes: true } });
};

it("what's deleted in Jobber is deleted here, once Jobber says so of that record", async () => {
  const { prisma } = await load();
  const own = await prisma.appointment.create({ data: { jobId: (await prisma.job.findFirstOrThrow({ where: { number: 7 } })).id } });
  const [gone] = jobber.visits!.splice(1, 1);
  const visits = () => prisma.appointment.count({ where: { id: { not: own.id } } });

  leftOut.add(gone.id); // the list was short, but the visit is there
  await copyAll();
  assert.deepEqual([await visits(), await deletedRow("visit", gone.id)], [3, null]);
  leftOut.clear();

  oneFails = "An error that says nothing about the record";
  await copyAll();
  assert.equal(await visits(), 3);
  const listed = await deletedRow("visit", gone.id);
  assert.equal(listed!.status, "new");
  assert.match(listed!.ours!, /says nothing/);

  oneFails = "Visit not found";
  await copyAll();
  oneFails = null;
  assert.equal(await visits(), 2);
  assert.ok(await prisma.appointment.findUnique({ where: { id: own.id } }), "one made here stays");
  const row = await deletedRow("visit", gone.id);
  assert.deepEqual([row!.status, row!.ours, row!.notes.filter((n) => n.body === "Deleted here too.").length], ["fixed", "Deleted", 1]);
  await copyAll();
  assert.equal((await deletedRow("visit", gone.id))!.notes.length, row!.notes.length, "nothing more to say");

  await prisma.appointment.delete({ where: { id: own.id } });
  jobber.visits!.push(gone);
  await copyAll();
  assert.equal(await visits(), 3, "it comes back when Jobber has it again");
});

it("two copies at once don't double anything", async () => {
  const { startCopy, continueCopy } = await load();
  const before = await totals();
  const [a, b] = await Promise.all([startCopy(), startCopy()]);
  assert.equal(a.runId, b.runId);
  assert.deepEqual([a.busy, b.busy].sort(), [false, true]);
  const states = (await Promise.all([continueCopy(a.runId, soon()), continueCopy(b.runId, soon())])).map((p) => p.state);
  assert.ok(states.includes("complete"), states.join());
  assert.deepEqual(await totals(), before);
});

it("invoices arrive with their payments; what we can't hold is listed", async () => {
  const { prisma } = await load();
  const [open, paid] = await Promise.all([31, 32].map((number) => prisma.invoice.findUniqueOrThrow({ where: { number }, include: { jobs: true, customer: true, payments: true, lineItems: { orderBy: { createdAt: "asc" } } } })));
  assert.deepEqual([open!.jobs[0]!.number, open!.status, Number(open!.total), open!.issueDate, open!.dueDate, open!.termsDays], [7, "sent", 30, "2026-12-01", "2026-12-16", 15]);
  assert.deepEqual(open!.lineItems.map((l) => l.description), ["Item 1", "Item 2"]);
  assert.deepEqual([paid!.status, paid!.payments.map((p) => Number(p.amount)).sort(), paid!.payments[0]!.recordedBy], ["paid", [10, 20], null]);
  assert.equal(await prisma.invoice.count(), 5);
  const marked = await prisma.invoice.findUniqueOrThrow({ where: { number: 36 }, include: { payments: true } });
  assert.deepEqual([marked.status, marked.payments.length], ["paid", 0]);
  assert.equal(await prisma.testingFinding.count({ where: { externalId: "I6" } }), 0);
  const listed = await prisma.testingFinding.findMany({ where: { kind: "invoice", field: "Can't be copied", status: "new" }, orderBy: { externalId: "asc" } });
  assert.deepEqual(listed.map((f) => f.externalId), ["I3"]);
  assert.match(listed[0]!.ours!, /number 32/);
});

it("a customer gets the terms of their latest invoice, unless those are the default", async () => {
  const { prisma } = await load();
  const latest = jobber.invoices!.find((i) => i.id === "I6");
  const before = { ...latest };
  const terms = async () => {
    const { customer, termsDays } = await prisma.invoice.findUniqueOrThrow({ where: { number: 36 }, include: { customer: true } });
    return [termsDays, customer.termsDays, customer.termsEnd];
  };
  assert.deepEqual(await terms(), [15, null, null], "Net 15 is the default");
  Object.assign(latest, { invoiceStatus: "draft", issuedDate: null, dueDate: null, invoiceNet: 30 });
  await copyAll();
  assert.deepEqual(await terms(), [30, 30, null]);
  Object.assign(latest, { ...before, dueDate: "2026-12-31T05:00:00Z", invoiceNet: null });
  noSuchField = "invoiceNet"; // the copy goes on without it
  await copyAll();
  noSuchField = null;
  assert.deepEqual(await terms(), [30, 30, null], "December 1 to 31 is 30 days");
  Object.assign(latest, { dueDate: before.dueDate, invoiceNet: 15 });
  await copyAll();
  assert.deepEqual(await terms(), [15, null, null]);
});

it("an invoice for several jobs or none arrives, with the tax the customer was billed", async () => {
  const { prisma } = await load();
  const get = (number: number) => prisma.invoice.findUniqueOrThrow({ where: { number }, include: { jobs: { orderBy: { number: "asc" } }, customer: true, property: true, lineItems: true } });
  const two = await get(34);
  assert.deepEqual([two.jobs.map((j) => j.number), two.customer.name, two.property?.address], [[7, 8], "Customer C1", "1 Main St"]);
  assert.deepEqual([Number(two.taxRate), Number(two.taxAmount), Number(two.total)], [7.25, 2.1, 32.1]);
  // Jobber's own total can be a few cents off the sum of the rest: ours is the same.
  const original = jobber.invoices!;
  jobber.invoices = original.map((i) => (i.id === "I5" ? { ...i, amounts: { ...i.amounts, total: 30.04, invoiceBalance: 30.04 } } : i));
  await copyAll();
  const odd = await get(35);
  assert.deepEqual([Number(odd.billedTotal), Number(odd.total), totalsFor(odd.lineItems, odd).total], [30.04, 30.04, 30.04]);
  assert.equal(await prisma.testingFinding.count({ where: { externalId: "I5" } }), 0);
  jobber.invoices = original;
  await copyAll();
  assert.equal((await get(35)).billedTotal, null);
  const none = await get(35);
  assert.deepEqual([none.jobs, none.customer.name, none.propertyId, Number(none.total)], [[], "Customer C1", null, 30]);
  assert.equal(await prisma.testingFinding.count({ where: { kind: "invoice", externalId: { in: ["I4", "I5"] } } }), 0);

  const was = jobber.invoices![3]!;
  jobber.invoices![3] = { ...was, archivedJobs: { nodes: [] } };
  await copyAll();
  assert.deepEqual((await get(34)).jobs.map((j) => j.number), [8], "a job taken off it in Jobber comes off here");
  jobber.invoices![3] = was;
  await copyAll();
  assert.deepEqual((await get(34)).jobs.map((j) => j.number), [7, 8]);
});

it("a property brings its tax rate, and what's made for it here starts with that", async () => {
  const { prisma } = await load();
  const { getSetting } = await import("../settings");
  const { taxFor } = await import("../pricing");
  const property = await prisma.property.findFirstOrThrow({ where: { address: "1 Main St" } });
  assert.equal(property.taxRateId, "TR1");
  assert.deepEqual(await getSetting("billing.taxRates"), { rates: [{ id: "TR1", name: "NC", rate: 7.25, parts: [4.75, 2, 0.5] }], defaultId: "TR1" });
  assert.deepEqual(await taxFor(property.id), { taxName: "NC", taxRate: 7.25, taxParts: [4.75, 2, 0.5] });
  assert.deepEqual(await taxFor(null), await taxFor(property.id), "the default");
  // The invoice has no parts of its own: they come from the rate with the same name.
  assert.deepEqual((await prisma.invoice.findUniqueOrThrow({ where: { number: 34 } })).taxParts.map(Number), [4.75, 2, 0.5]);

  const [was] = jobber.properties!;
  jobber.properties![0] = { ...was, taxRate: { ...was.taxRate, tax: 8.25, components: [{ tax: 4.75 }, { tax: 3.5 }] } };
  await copyAll();
  assert.equal((await taxFor(property.id)).taxRate, 8.25, "a rate that changes in Jobber changes here");
  jobber.properties![0] = was;
  await copyAll();
});

it("hours and expenses arrive; a timer that's running waits", async () => {
  const { prisma } = await load();
  const entries = await prisma.timeEntry.findMany({ include: { job: true, user: true, approver: true }, orderBy: { approvalStatus: "asc" } });
  assert.equal(entries.length, 2);
  const onJob = entries.find((e) => e.job)!;
  const driving = entries.find((e) => !e.job)!;
  assert.deepEqual([onJob.job!.number, onJob.user.email, onJob.approvalStatus, onJob.approver?.fullName, Number(onJob.laborRate)], [7, "new@example.com", "approved", "Owner", 20]);
  assert.deepEqual([driving.category, driving.approvalStatus], ["Driving", "pending"]);
  const expense = await prisma.expense.findFirstOrThrow({ include: { job: true, enterer: true } });
  assert.deepEqual([expense.name, Number(expense.amount), expense.spentOn, expense.job?.number, expense.enterer.email], ["Cable", 12.5, "2026-12-02", 7, "new@example.com"]);
  assert.equal(await prisma.testingFinding.count({ where: { kind: { in: ["time", "expense"] } } }), 0);

  jobber.timeSheetEntries![2] = time("T3");
  await copyAll();
  assert.equal(await prisma.timeEntry.count(), 3, "it's copied once it's stopped");
});

it("hours on an assessment are on its request; without Jobber's answer they arrive as General", async () => {
  const { prisma } = await load();
  const entries = jobber.timeSheetEntries!;
  const find = async () => prisma.timeEntry.findUniqueOrThrow({
    where: { id: (await prisma.testingLink.findUniqueOrThrow({ where: { kind_externalId: { kind: "time", externalId: "T4" } } })).localId! },
    include: { request: { include: { assessment: true } } },
  });
  jobber.timeSheetEntries = [...entries, time("T4", { job: null, label: "Assessment", targetItem: { __typename: "Assessment", id: "A1" } })];
  await copyAll();
  const onAssessment = await find();
  assert.deepEqual([onAssessment.jobId, onAssessment.category, onAssessment.request?.assessment?.instructions], [null, null, "Check the door"]);

  // Its request can't go while the hours are still there.
  const request = jobber.requests!;
  jobber.requests = [];
  await copyAll();
  assert.match((await deletedRow("request", "R1"))!.ours!, /1 time entry/);
  jobber.requests = request;

  noSuchField = "targetItem";
  jobber.timeSheetEntries = [...entries, time("T4", { job: null })];
  await copyAll();
  noSuchField = null;
  const without = await find();
  assert.deepEqual([without.id, without.requestId, without.category], [onAssessment.id, null, "General"]);

  // Of an assessment we don't have: listed, not guessed.
  jobber.timeSheetEntries = [...entries, time("T4", { job: null, targetItem: { __typename: "Assessment", id: "A9" } })];
  await copyAll();
  assert.match((await prisma.testingLink.findUniqueOrThrow({ where: { kind_externalId: { kind: "time", externalId: "T4" } } })).problem!, /assessment/);
  jobber.timeSheetEntries = entries;
  await copyAll();
});

it("a whole customer deleted in Jobber goes with everything on it; something made here keeps its job", async () => {
  const { prisma } = await load();
  const before = await totals();
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@example.com" } });
  const everything = { ...jobber };
  const user = jobber.users!;
  for (const key of Object.keys(jobber)) if (key !== "users") jobber[key] = [];
  jobber.users = user.slice(0, 1); // team members are never deleted
  const job = await prisma.job.findFirstOrThrow({ where: { number: 7 } });
  const note = await prisma.jobNote.create({ data: { jobId: job.id, userId: owner.id, body: "Mine" } });
  const users = await prisma.user.count();
  await copyAll();
  assert.deepEqual((await prisma.job.findMany({ where: { number: { lt: 90_000 } } })).map((j) => j.number), [7]);
  assert.match((await deletedRow("job", "J1"))!.ours!, /1 note/);
  assert.match((await deletedRow("property", "P1"))!.ours!, /1 job/);
  assert.equal(await prisma.user.count(), users);

  await prisma.jobNote.delete({ where: { id: note.id } });
  const { id: customerId } = await prisma.customer.findFirstOrThrow({ where: { name: "Customer C1" } });
  const contact = await prisma.contact.create({ data: { customerId, name: "Added here" } });
  await copyAll();
  assert.match((await deletedRow("customer", "C1"))!.ours!, /1 contact added here/);
  await prisma.contact.delete({ where: { id: contact.id } });
  await copyAll();
  const names = (await prisma.customer.findMany()).map((c) => c.name);
  assert.deepEqual(names, ["Test customer"], "only what was made here is left");
  assert.deepEqual([await prisma.invoice.count(), await prisma.payment.count(), await prisma.timeEntry.count(), await prisma.expense.count(), await prisma.quote.count(), await prisma.serviceRequest.count()], [0, 0, 0, 0, 0, 0]);

  Object.assign(jobber, everything);
  await copyAll();
  assert.deepEqual(await totals(), before);
});

it("a changed payment is changed here, and one recorded here stays", async () => {
  const { prisma } = await load();
  const { id } = await prisma.invoice.findUniqueOrThrow({ where: { number: 31 } });
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@example.com" } });
  await prisma.payment.create({ data: { invoiceId: id, amount: 1, method: "Check", paidOn: "2026-12-05", recordedBy: owner.id } });
  jobber.invoices![0] = invoice("I1", "31", { paymentRecords: { nodes: [payment("M3", 4)] } });
  await copyAll();
  jobber.invoices![0] = invoice("I1", "31", { paymentRecords: { nodes: [payment("M3", 5)] } });
  await copyAll();
  const payments = await prisma.payment.findMany({ where: { invoiceId: id } });
  assert.deepEqual(payments.map((p) => Number(p.amount)).sort(), [1, 5]);
});

it("an invoice we can't hold any more still counts as copied, and comes back without a double", async () => {
  const { prisma } = await load();
  const { isCopiedInvoice } = await import("./copied");
  const { id } = await prisma.invoice.findUniqueOrThrow({ where: { number: 31 } });
  const was = jobber.invoices![0]!;
  jobber.invoices![0] = { ...was, invoiceNumber: "31-A" };
  await copyAll();
  assert.equal(await prisma.testingFinding.count({ where: { externalId: "I1", field: "Can't be copied", status: "new" } }), 1);
  assert.equal(await isCopiedInvoice(id), true);
  jobber.invoices![0] = was;
  await copyAll();
  assert.equal((await prisma.testingLink.findFirstOrThrow({ where: { kind: "invoice", externalId: "I1" } })).localId, id);
  assert.equal(await prisma.invoice.count({ where: { number: { lt: 90_000 } } }), 5);
});

it("falling due in Jobber doesn't undo what was changed here; voiding it there does", async () => {
  const { prisma } = await load();
  const { id } = await prisma.invoice.findUniqueOrThrow({ where: { number: 31 } });
  await prisma.invoice.update({ where: { id }, data: { subject: "Changed here" } });
  const was = jobber.invoices![0]!;
  const now = async (invoiceStatus: string) => {
    jobber.invoices![0] = { ...was, invoiceStatus };
    await copyAll();
    const { subject, status } = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    return [subject, status];
  };
  assert.deepEqual(await now("awaiting_payment"), ["Changed here", "sent"]);
  assert.deepEqual(await now("bad_debt"), ["Cameras", "bad_debt"]);
  assert.deepEqual(await now("voided"), ["Cameras", "void"]);
  assert.deepEqual(await now("past_due"), ["Cameras", "sent"]);
});

it("a deleted invoice gives up its number, and the next number chosen here isn't moved back", async () => {
  const { prisma } = await load();
  const [second] = jobber.invoices!.splice(1, 1); // I2 has 32, which I3 wants too
  await copyAll();
  await prisma.$executeRawUnsafe(`SELECT setval('invoices_number_seq', 5000, false)`);
  await copyAll();
  const link = await prisma.testingLink.findFirstOrThrow({ where: { kind: "invoice", externalId: "I3" } });
  assert.equal((await prisma.invoice.findUniqueOrThrow({ where: { number: 32 } })).id, link.localId);
  assert.equal(await prisma.invoice.count({ where: { number: 90_032 } }), 0, "the deleted one is gone, not moved to another number");
  const [next] = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT nextval('invoices_number_seq') AS n`);
  assert.equal(Number(next!.n), 5000);
  jobber.invoices!.push(second!);
});

it("copied invoices and payments never go to QuickBooks; our own still do", async () => {
  const { prisma, encryptToken } = await load();
  const { pushInvoice, linkCustomer, customersToReview, countCustomersToReview } = await import("../qbo-invoices");
  const { pushPayment, pushPendingPayments } = await import("../qbo-payments");
  const later = new Date(Date.now() + 3_600_000);
  await prisma.qboConnection.create({ data: { realmId: "77", environment: "sandbox", accessTokenEnc: encryptToken("a"), refreshTokenEnc: encryptToken("r"), accessTokenExpiresAt: later, refreshTokenExpiresAt: later } });
  const copied = await prisma.invoice.findUniqueOrThrow({ where: { number: 31 }, include: { jobs: true, payments: true } });

  // Not linked to a QuickBooks customer: it isn't put up for review either.
  assert.equal(await pushInvoice(copied.id), "off");
  assert.notEqual((await prisma.customer.findUniqueOrThrow({ where: { id: copied.customerId } })).qboSyncStatus, "pending");
  assert.deepEqual([(await customersToReview()).length, await countCustomersToReview()], [0, 0]);

  const own = await prisma.invoice.create({ data: { number: 900, customerId: copied.customerId, jobs: { connect: { id: copied.jobs[0]!.id } }, status: "sent", total: 5, lineItems: { create: { description: "Ours", quantity: 1, unitPrice: 5, lineTotal: 5, taxable: false } } } });
  const [review] = await customersToReview();
  assert.deepEqual(review?.invoices.map((i) => i.number), [900]);
  assert.deepEqual(await linkCustomer(copied.customerId, { id: "9" }), { pushed: 1, failed: 0 });
  assert.ok((await prisma.invoice.findUniqueOrThrow({ where: { id: own.id } })).qboInvoiceId);
  assert.equal(toQuickBooks.filter((r) => r === "POST /invoice").length, 1, "only ours");

  // Linked now, and still nothing: retry, edit and payments all come through here.
  assert.equal(await pushInvoice(copied.id), "off");
  await prisma.invoice.update({ where: { id: copied.id }, data: { qboInvoiceId: "51", qboRealmId: "77" } });
  assert.equal(await pushInvoice(copied.id), "off");
  for (const p of copied.payments) assert.equal(await pushPayment(p.id), "off");
  await pushPendingPayments(copied.id);
  assert.equal(toQuickBooks.filter((r) => r.startsWith("POST")).length, 1);
});

it("a quote and a job keep Jobber's tax when it's a cent off ours", async () => {
  const { prisma } = await load();
  const [quotes, jobs] = [jobber.quotes!, jobber.jobs!];
  const nc = { name: "NC", tax: 7.25 };
  jobber.quotes = quotes.map((q) => (q.id === "Q1" ? { ...q, taxDetails: { totalTaxRate: nc }, amounts: { ...q.amounts, taxAmount: 2.17, total: 32.17 } } : q));
  jobber.jobs = jobs.map((j) => (j.id === "J1" ? { ...j, taxDetails: { totalTaxAmount: 2.17, totalTaxRate: nc }, total: 17.17 } : j)); // its line is 15
  await copyAll();
  const quote = await prisma.quote.findUniqueOrThrow({ where: { number: 5 } });
  const job = await prisma.job.findUniqueOrThrow({ where: { number: 7 }, include: { lineItems: true } });
  assert.deepEqual([Number(quote.taxAmount), Number(quote.total)], [2.17, 32.17]);
  assert.deepEqual([totalsFor(job.lineItems, job).tax, totalsFor(job.lineItems, job).total], [2.17, 17.17]);
  assert.equal(await prisma.testingFinding.count({ where: { externalId: { in: ["Q1", "J1"] }, field: { in: ["Tax", "Total"] }, status: { not: "fixed" } } }), 0);
  Object.assign(jobber, { quotes, jobs });
  await copyAll();
});

it("the daily copy is due at 4 AM Eastern, also after a copy the day before", async () => {
  const { prisma, dailyCopyDue } = await load();
  const { id } = await prisma.testingRun.findFirstOrThrow({ orderBy: { startedAt: "desc" } });
  const due = async (finished: string, now: string, status = "complete") => {
    const finishedAt = new Date(finished);
    await prisma.testingRun.updateMany({ where: { id: { not: id } }, data: { startedAt: new Date("2026-01-01T00:00:00Z") } });
    await prisma.testingRun.update({ where: { id }, data: { status, startedAt: new Date(finishedAt.getTime() - 600_000), finishedAt } });
    return dailyCopyDue(new Date(now));
  };
  const lastAfternoon = "2026-12-29T21:48:00Z"; // 4:48 PM
  assert.equal(await due(lastAfternoon, "2026-12-30T08:55:00Z"), false, "3:55 AM");
  assert.equal(await due(lastAfternoon, "2026-12-30T09:00:10Z"), true, "4:00 AM");
  assert.equal(await due("2026-12-30T04:30:00Z", "2026-12-30T09:20:00Z"), true, "one shortly before midnight doesn't put it off");
  assert.equal(await due("2026-12-30T09:12:00Z", "2026-12-30T15:00:00Z"), false, "once a day");
  assert.equal(await due("2026-12-30T09:12:00Z", "2026-12-30T15:00:00Z", "failed"), false, "a failed one isn't tried over and over");
  assert.equal(await due("2027-06-30T20:00:00Z", "2027-07-01T09:00:10Z"), true, "in summer the nightly job comes at 5 AM");
});

it("payments in the real QuickBooks come here, wait for Jobber, and are never doubled", async () => {
  const { prisma, encryptToken } = await load();
  const inQuickBooks = (Id: string, DocNumber: string, TotalAmt: number, Balance: number) => ({ Id, DocNumber, TxnDate: "2026-12-01", TotalAmt, Balance });
  const paid = (Id: string, amount: number) => ({ Id, TxnDate: "2026-12-20", PaymentRefNum: "1001", PaymentMethodRef: { value: "2" }, Line: [{ Amount: amount, LinkedTxn: [{ TxnId: "Q31", TxnType: "Invoice" }] }] });
  // In Jobber: 5 paid of 30. In QuickBooks: that 5 and another 25.
  real.Invoice = [inQuickBooks("Q31", "31", 30, 0), inQuickBooks("Q32", "32", 30, 0), inQuickBooks("Q34", "34", 32.1, 32.1), inQuickBooks("Q35", "35", 31, 31)]; // 35 is 30 here; 36 isn't there
  real.Payment = [paid("P1", 5), paid("P2", 25)];
  await prisma.testingConnection.create({ data: { system: "quickbooks", accountId: "88", accountName: "Real", accessTokenEnc: encryptToken("a"), refreshTokenEnc: encryptToken("r"), accessTokenExpiresAt: new Date(Date.now() + 3_600_000) } });
  const i = jobber.invoices!.findIndex((x) => x.id === "I1");
  const was = jobber.invoices![i]!;
  const withPayments = (...payments: object[]) => (jobber.invoices![i] = { ...was, paymentRecords: { nodes: payments }, amounts: { ...was.amounts, invoiceBalance: 25 } });
  const now = async () => {
    const invoice = await prisma.invoice.findUniqueOrThrow({ where: { number: 31 }, include: { payments: { where: { recordedBy: null }, orderBy: { amount: "asc" } } } });
    return [invoice.status, ...invoice.payments.map((p) => `${Number(p.amount)} ${p.method} ${p.qboPaymentId ?? "Jobber"}`)];
  };
  const finding = (kind: string, externalId: string, field: string) => prisma.testingFinding.findUnique({ where: { kind_externalId_field: { kind, externalId, field } } });
  const ids = new Map((await prisma.invoice.findMany()).map((x) => [x.number, x.id]));
  await prisma.payment.deleteMany({ where: { invoiceId: ids.get(31)!, recordedBy: { not: null } } });

  withPayments(payment("M3", 5));
  for (const again of [false, true]) {
    await copyAll();
    assert.deepEqual(await now(), ["paid", "5 Other Jobber", "25 Check P2"], again ? "a second time" : "");
  }
  const row = await finding("invoice", "I1", "Balance");
  assert.deepEqual([row?.status, row?.theirs, row?.ours], ["waiting", "$25.00", "$0.00"]);
  const listed = await prisma.testingFinding.findMany({ where: { kind: "quickbooks", externalId: { in: [31, 34, 35, 36].map((n) => ids.get(n)!) } }, orderBy: { label: "asc" } });
  assert.deepEqual(listed.map((f) => [f.label, f.field, f.theirs, f.ours]), [["Invoice #35", "Total", "$31.00", "$30.00"], ["Invoice #36", "Not in QuickBooks", "Not found", "Paid"]]);

  // QuickBooks doesn't answer: Jobber's copy still finishes, and the list stays.
  real.down = true;
  assert.equal((await copyAll()).state, "complete");
  assert.equal((await finding("error", "quickbooks", "Error"))?.status, "new");
  assert.equal((await finding("quickbooks", ids.get(35)!, "Total"))?.status, "new");
  assert.deepEqual(await now(), ["paid", "5 Other Jobber", "25 Check P2"]);
  real.down = false;

  // Taken out of QuickBooks again.
  real.Payment = [paid("P1", 5)];
  real.Invoice[0] = inQuickBooks("Q31", "31", 30, 25);
  await copyAll();
  assert.deepEqual(await now(), ["sent", "5 Other Jobber"]);
  assert.equal((await finding("error", "quickbooks", "Error"))?.status, "fixed");

  // Back, and then marked in Jobber too: Jobber's takes its place.
  real.Payment = [paid("P1", 5), paid("P2", 25)];
  real.Invoice[0] = inQuickBooks("Q31", "31", 30, 0);
  await copyAll();
  assert.deepEqual(await now(), ["paid", "5 Other Jobber", "25 Check P2"]);
  jobber.invoices![i] = { ...was, invoiceStatus: "paid", paymentRecords: { nodes: [payment("M3", 5), payment("M4", 25)] }, amounts: { ...was.amounts, invoiceBalance: 0 } };
  await copyAll();
  assert.deepEqual(await now(), ["paid", "5 Other Jobber", "25 Other Jobber"]);
  assert.equal((await finding("invoice", "I1", "Balance"))?.status, "fixed");

  assert.deepEqual([...new Set(real.requests)], ["GET SELECT"], "the real QuickBooks is only read");
});
