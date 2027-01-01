// A job's status after invoicing, and the invoice reminders of a recurring one,
// in a database. Needs an empty one of
// its own: TEST_DATABASE_URL (never a real one). Skipped without it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { addCalendarDays, businessDateString, businessTimeToDate } from "./time";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const it = (name: string, fn: () => Promise<void>) => test(name, { skip: !url }, fn);
const today = businessDateString();
const day = (n: number) => addCalendarDays(today, n);
let number = 100;

async function load() {
  const [{ prisma }, billing] = await Promise.all([import("./prisma"), import("./job-billing")]);
  return { prisma, ...billing };
}

/** A job of 9 days, today in the middle, with a visit yesterday, today and tomorrow. */
async function makeJob(billing: object, status: "scheduled" | "completed" = "scheduled") {
  const { prisma } = await load();
  const customer = await prisma.customer.create({ data: { name: "Customer" } });
  const property = await prisma.property.create({ data: { customerId: customer.id } });
  const visit = (n: number, state: "done" | "scheduled") => ({ startTime: businessTimeToDate(day(n), "09:00"), endTime: businessTimeToDate(day(n), "10:00"), status: state });
  return prisma.job.create({
    data: {
      number: number++, title: "Job", type: "recurring", status, customerId: customer.id, propertyId: property.id, billing,
      scheduledStart: businessTimeToDate(day(-4), "09:00"), scheduledEnd: businessTimeToDate(day(4), "09:00"),
      lineItems: { create: [{ description: "Service", quantity: 1, unitPrice: 100, lineTotal: 100 }] },
      appointments: { create: [visit(-1, "done"), visit(0, "done"), visit(1, "scheduled")] },
    },
    include: { appointments: { orderBy: { startTime: "asc" } } },
  });
}
const plan = async (jobId: string, from?: string) => {
  const { prisma, planReminders } = await load();
  await prisma.$transaction((tx) => planReminders(tx, jobId, from));
};
const read = async (jobId: string) => {
  const { prisma } = await load();
  const { status, invoiceReminders } = await prisma.job.findUniqueOrThrow({ where: { id: jobId }, include: { invoiceReminders: { orderBy: { dueOn: "asc" } } } });
  return { status, reminders: invoiceReminders };
};
const bill = async (jobId: string, visitIds: string[], chosen: string | null = null) => {
  const { prisma, lockJobBilling, remindersSettledBy, syncJobBilling } = await load();
  return prisma.$transaction(async (tx) => {
    const { job } = await lockJobBilling(tx, jobId);
    const reminders = remindersSettledBy(job, visitIds, chosen).map((id) => ({ id }));
    const made = await tx.invoice.create({
      data: { number: number++, customerId: job.customerId, status: "draft", total: 100, jobs: { connect: { id: jobId } }, visits: { connect: visitIds.map((id) => ({ id })) }, reminders: { connect: reminders } },
    });
    await syncJobBilling(tx, jobId);
    return made;
  });
};
const daily = { every: 2, unit: "day", weekdays: [] };

it("a custom schedule gives its days; planning again changes nothing", async () => {
  const job = await makeJob({ type: "fixed", frequency: "custom", repeat: daily });
  await plan(job.id, day(-4));
  const first = await read(job.id);
  assert.deepEqual(first.reminders.map((r) => r.dueOn), [-4, -2, 0, 2, 4].map(day));
  await plan(job.id);
  assert.deepEqual((await read(job.id)).reminders, first.reminders);
});

it("at a fixed price an invoice settles one reminder; voiding it opens that again", async () => {
  const { prisma } = await load();
  const job = await makeJob({ type: "fixed", frequency: "custom", repeat: daily });
  await plan(job.id, day(-4));
  const invoice = await bill(job.id, []);
  const settled = async () => (await read(job.id)).reminders.filter((r) => r.invoiceId).map((r) => r.dueOn);
  assert.deepEqual(await settled(), [day(-4)]);
  await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "void" } });
  await bill(job.id, []);
  assert.deepEqual(await settled(), [day(-4)]);
});

it("after each visit: a reminder per completed visit, gone when it's billed or not completed any more", async () => {
  const { prisma, visitsChanged } = await load();
  const job = await makeJob({ type: "visit", frequency: "visit", repeat: null });
  const [first, second] = job.appointments;
  await plan(job.id);
  assert.deepEqual((await read(job.id)).reminders.map((r) => r.appointmentId).sort(), [first!.id, second!.id].sort());
  await prisma.$transaction(async (tx) => {
    await tx.appointment.update({ where: { id: second!.id }, data: { status: "scheduled" } });
    await visitsChanged(tx, job.id);
  });
  assert.deepEqual((await read(job.id)).reminders.map((r) => r.appointmentId), [first!.id]);
  const invoice = await bill(job.id, [first!.id]);
  assert.deepEqual((await read(job.id)).reminders.map((r) => r.invoiceId), [invoice.id]);
});

it("a finished job requires invoicing until its visits are billed, then it's archived", async () => {
  const { prisma, syncJobBilling } = await load();
  const job = await makeJob({ type: "visit", frequency: "close", repeat: null });
  await plan(job.id);
  assert.equal((await read(job.id)).reminders.length, 0);
  await prisma.$transaction(async (tx) => {
    await tx.appointment.updateMany({ where: { jobId: job.id }, data: { status: "done" } });
    await tx.job.update({ where: { id: job.id }, data: { status: "completed" } });
    await syncJobBilling(tx, job.id);
  });
  const finished = await read(job.id);
  assert.deepEqual([finished.status, finished.reminders.map((r) => [r.kind, r.dueOn])], ["completed", [["close", today]]]);
  const invoice = await bill(job.id, job.appointments.map((v) => v.id));
  assert.equal((await read(job.id)).status, "invoiced");
  // Without its invoice it isn't.
  await prisma.$transaction(async (tx) => {
    await tx.invoice.update({ where: { id: invoice.id }, data: { status: "void" } });
    await syncJobBilling(tx, job.id);
  });
  assert.equal((await read(job.id)).status, "completed");
});

it("as needed never asks, also not once it's finished", async () => {
  const { prisma, syncJobBilling } = await load();
  const job = await makeJob({ type: "visit", frequency: "needed", repeat: null });
  await plan(job.id);
  await prisma.$transaction(async (tx) => {
    await tx.job.update({ where: { id: job.id }, data: { status: "completed" } });
    await syncJobBilling(tx, job.id);
  });
  const after = await read(job.id);
  assert.deepEqual([after.status, after.reminders.length], ["invoiced", 0]);
});

it("an invoice doesn't finish a one-off job; it's archived once it's both invoiced and completed", async () => {
  const { prisma, syncJobBilling } = await load();
  const finish = (jobId: string, status: "scheduled" | "completed") => prisma.$transaction(async (tx) => {
    await tx.job.update({ where: { id: jobId }, data: { status } });
    await syncJobBilling(tx, jobId);
  });
  const oneOff = async () => {
    const { id } = await makeJob({});
    await prisma.job.update({ where: { id }, data: { type: "one_off" } });
    return id;
  };
  const status = async (jobId: string) => (await read(jobId)).status;

  // Invoiced first.
  const early = await oneOff();
  const invoice = await bill(early, []);
  assert.equal(await status(early), "scheduled");
  await finish(early, "completed");
  assert.equal(await status(early), "invoiced");
  await finish(early, "scheduled");
  assert.equal(await status(early), "scheduled");
  await finish(early, "completed");
  await prisma.$transaction(async (tx) => {
    await tx.invoice.update({ where: { id: invoice.id }, data: { status: "void" } });
    await syncJobBilling(tx, early);
  });
  assert.equal(await status(early), "completed");

  // Completed first.
  const late = await oneOff();
  await finish(late, "completed");
  assert.equal(await status(late), "completed");
  await bill(late, []);
  assert.equal(await status(late), "invoiced");
});
