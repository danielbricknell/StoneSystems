// Needs a throwaway database in TEST_DATABASE_URL (see job-billing.test.ts).
import { PRESETS } from "./permission-rules";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED = url;

test("clocking in on an assessment without signal", { skip: !url }, async () => {
  const [{ applyFieldChanges }, { prisma }] = await Promise.all([import("./field-sync"), import("./prisma")]);
  const role = await prisma.role.create({ data: { name: "Field Technician", permissions: {} } });
  const depot = await prisma.depot.create({ data: { name: "Sync depot" } });
  const user = await prisma.user.create({ data: { fullName: "Sync Tester", email: `${randomUUID()}@example.com`, passwordHash: "x", permissions: PRESETS.fieldCrew, roleId: role.id, depotId: depot.id } });
  const request = await prisma.serviceRequest.create({ data: { source: "office", title: "New door", receivedAt: new Date(), assessment: { create: {} } } });
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const change = (type: string, minutesAgo: number, more: object) => ({ id: randomUUID(), userId: user.id, type, jobId: null, at: at(minutesAgo), ...more });

  const general = change("clock-in", 60, {});
  const start = change("clock-in", 50, { requestId: request.id });
  const stop = change("clock-out", 20, { requestId: request.id, clockInChangeId: start.id, then: "general" });
  const results = await applyFieldChanges(user.id, [general, start, start, stop]);
  assert.deepEqual(results.map((r) => r.status), ["applied", "applied", "duplicate", "applied"]);

  const entries = await prisma.timeEntry.findMany({ where: { userId: user.id }, orderBy: { clockIn: "asc" } });
  assert.deepEqual(entries.map((e) => [e.requestId, e.category, e.billable, e.clockOut !== null]), [
    [null, "General", false, true],
    [request.id, null, false, true],
    [null, "General", false, false],
  ]);

  const bad = await applyFieldChanges(user.id, [
    change("clock-in", 5, { requestId: randomUUID() }), // no such request
    change("clock-in", 5, { requestId: request.id, jobId: randomUUID() }), // both
  ]);
  assert.deepEqual(bad.map((r) => r.status), ["rejected", "rejected"]);
  assert.equal(await prisma.timeEntry.count({ where: { userId: user.id } }), 3);
});
