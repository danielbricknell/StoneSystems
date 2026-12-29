import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_DATE, visitStart, visitWhen } from "./visits";
import { jobListDate, jobListStatus, visitIsLate, visitIsUnscheduled } from "./work-status";

const now = new Date("2026-12-29T17:00:00Z");
const on = (day: string, status = "scheduled") => ({ startTime: new Date(`${day}T14:00:00Z`), endTime: new Date(`${day}T16:00:00Z`), status });
const undated = (status = "scheduled") => ({ ...NO_DATE, status });
const job = (appointments: (ReturnType<typeof on> | ReturnType<typeof undated>)[], dates: [string, string] | null = null) => ({
  status: "scheduled", appointments,
  scheduledStart: dates && new Date(`${dates[0]}T14:00:00Z`), scheduledEnd: dates && new Date(`${dates[1]}T16:00:00Z`),
});
const status = (...args: Parameters<typeof job>) => jobListStatus(job(...args), now);

test("a visit without a date is unscheduled, never late", () => {
  assert.equal(visitIsLate(undated(), now), false);
  assert.equal(visitIsUnscheduled(undated()), true);
  assert.equal(visitIsUnscheduled(undated("done")), false);
  assert.deepEqual([visitWhen(NO_DATE), visitStart(NO_DATE)], ["Unscheduled", "To be scheduled"]);
});

test("a job's status with visits that have no date", () => {
  assert.equal(status([undated()]), "unscheduled");
  assert.equal(status([on("2026-12-20", "done"), undated()]), "unscheduled");
  assert.equal(status([undated(), on("2026-12-30")]), "upcoming");
  assert.equal(status([undated(), on("2026-12-29")]), "today");
  assert.equal(status([undated(), on("2026-12-28")]), "late");
  assert.equal(status([undated("done")]), "action_required");
});

test("a visit is late once it has ended, its job only the next day", () => {
  const visit = on("2026-12-29"); // ends at 16:00
  assert.equal(visitIsLate(visit, new Date("2026-12-29T16:00:00Z")), false);
  assert.equal(visitIsLate(visit, new Date("2026-12-29T16:00:01Z")), true);
  assert.equal(visitIsLate(on("2026-12-29", "done"), now), false);
  assert.equal(status([visit]), "today");
  assert.equal(jobListStatus(job([visit]), new Date("2026-12-30T05:00:00Z")), "late");
});

test("a job that never had a visit is active after its dates, not late", () => {
  assert.equal(status([], ["2026-12-08", "2026-12-09"]), "ongoing");
  assert.equal(status([], ["2026-12-28", "2026-12-30"]), "today");
  assert.equal(status([], ["2026-12-30", "2026-12-31"]), "upcoming");
  assert.equal(status([]), "unscheduled");
});

test("the date in the list comes from visits that have one", () => {
  assert.equal(jobListDate(job([undated(), on("2026-12-30")]))?.toISOString(), "2026-12-30T14:00:00.000Z");
  assert.equal(jobListDate(job([undated()])), null);
});
