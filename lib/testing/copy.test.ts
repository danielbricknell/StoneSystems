// The copy itself, against a stand-in for Jobber. Needs an empty database of
// its own: TEST_DATABASE_URL (never a real one). Skipped without it.

import assert from "node:assert/strict";
import { before, test } from "node:test";

const url = process.env.TEST_DATABASE_URL;
if (url) {
  process.env.DATABASE_URL = url;
  process.env.SESSION_SECRET ??= "only-for-this-test-only-for-this-test";
  Object.assign(process.env, { JOBBER_CLIENT_ID: "id", JOBBER_CLIENT_SECRET: "secret", JOBBER_REDIRECT_URI: "http://localhost/cb" });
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
  clients: ["C1", "C2", "C3"].map((id) => ({ id, name: `Customer ${id}`, phone: null, email: null, createdAt: at, jobberWebUri: "https://example.com", billingAddress: null, contacts: { nodes: [] } })),
  properties: [{ id: "P1", name: null, jobberWebUri: "", client: { id: "C1" }, address: { street1: "1 Main St" } }],
  requests: [{ id: "R1", title: "Camera", requestStatus: "converted", source: "", createdAt: at, jobberWebUri: "", client: { id: "C1" }, property: { id: "P1" }, contactName: null, email: null, phone: null }],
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

let failOn: string | null = null;
let tokenRequests = 0;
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
  return Promise.all([prisma.user.count(), prisma.customer.count(), prisma.property.count(), prisma.serviceRequest.count(), prisma.quoteLineItem.count(), prisma.job.count(), prisma.jobLineItem.count(), prisma.appointment.count(), prisma.appointmentMember.count(), prisma.testingLink.count()]);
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
    const { query, variables } = JSON.parse(String(init.body));
    const root = /\{ (\w+)\(first/.exec(query)![1]!;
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
  const owner = await prisma.user.create({ data: { fullName: "Owner", email: "owner@example.com", passwordHash: "kept", roleId: admin.id, depotId: depot.id } });
  // A record made while testing that already uses Jobber's number.
  const customer = await prisma.customer.create({ data: { name: "Test customer" } });
  const property = await prisma.property.create({ data: { customerId: customer.id } });
  await prisma.job.create({ data: { number: 7, title: "Test job", type: "small_job", customerId: customer.id, propertyId: property.id } });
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
  assert.equal(await prisma.testingFinding.count({ where: { status: { not: "fixed" } } }), 0);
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

it("changed lines keep their ids, and a deleted record is listed, not removed", async () => {
  const { prisma } = await load();
  const mine = { job: { number: 7 } };
  const [first] = await prisma.jobLineItem.findMany({ where: mine, orderBy: { createdAt: "asc" } });
  jobber.jobs![0] = { ...jobber.jobs![0], total: 15, lineItems: lines(15) };
  const [gone] = jobber.visits!.splice(1, 1);
  await copyAll();
  const after = await prisma.jobLineItem.findMany({ where: mine });
  assert.deepEqual(after.map((l) => [l.id, Number(l.unitPrice)]), [[first!.id, 15]]);
  assert.equal(await prisma.appointment.count(), 3);
  const listed = await prisma.testingFinding.findFirstOrThrow({ where: { kind: "visit", externalId: gone.id } });
  assert.equal(listed.field, "Deleted in Jobber");
  jobber.visits!.push(gone);
  await copyAll();
  assert.equal((await prisma.testingFinding.findUniqueOrThrow({ where: { id: listed.id } })).status, "fixed");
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
