import assert from "node:assert/strict";
import { test } from "node:test";
import type { OutboxItem } from "./offline-store";
import { isGeneralTimer, openTimer, stopChange } from "./open-timer";
import { readBack } from "./time-back";
import { isGeneral, onJob, onRequest, parseWork, underCategory, workHref, workTitle, workValue } from "./time-work";
import type { WorkPack } from "./work-pack";

test("work goes into the box and comes back the same", () => {
  for (const work of [onJob("j1"), onRequest("r1"), underCategory("Driving: far")]) assert.deepEqual(parseWork(workValue(work)), work);
  for (const nonsense of [null, "", "job:", "request:", "category:", "visit:1"]) assert.equal(parseWork(nonsense), null);
});

test("time on a request is titled and linked as the request, and isn't General", () => {
  const request = { title: null, customerName: "Ann" };
  assert.equal(workTitle({ job: null, request, category: null }), "Request from Ann");
  assert.equal(workTitle({ job: null, request: { ...request, title: "New door" }, category: null }), "New door");
  assert.equal(workHref(onRequest("r1")), "/service-requests/r1");
  assert.equal(workHref(underCategory("General")), null);
  assert.equal(isGeneral(onRequest("r1")), false);
  assert.equal(isGeneral(underCategory("General")), true);
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(readBack(`/service-requests/${id}`), `/service-requests/${id}`);
});

test("the phone shows an assessment's timer, and General after it", () => {
  const pack = {
    userId: "u1",
    openEntry: { id: "e1", jobId: null, requestId: null, jobTitle: "General", clockIn: "2026-12-31T14:00:00Z" },
    visits: [{ id: "a1", kind: "assessment", job: { id: "r1", title: "New door" } }],
  } as unknown as WorkPack;
  const clockIn = { id: "c1", userId: "u1", at: "2026-12-31T15:00:00Z", type: "clock-in", jobId: null, requestId: "r1" } as OutboxItem;
  const timer = openTimer(pack, [clockIn])!;
  assert.deepEqual([timer.jobId, timer.requestId, timer.jobTitle, timer.resumeGeneral, isGeneralTimer(timer)], [null, "r1", "New door", true, false]);
  const stop = { ...stopChange(timer, "general"), id: "c2", userId: "u1", at: "2026-12-31T16:00:00Z" } as OutboxItem;
  assert.equal(isGeneralTimer(openTimer(pack, [clockIn, stop])!), true);
  // A copy saved by an older version of the app has no requestId.
  const old = { ...pack, openEntry: { ...pack.openEntry!, requestId: undefined } };
  assert.equal(isGeneralTimer(openTimer(old, [])!), true);
});
