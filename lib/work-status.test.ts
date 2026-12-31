import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_DATE, visitStart, visitWhen } from "./visits";
import { customerStatus, jobEndsSoon, jobListDate, jobListStatus, requestListStatus, visitIsLate, visitIsUnscheduled } from "./work-status";

const now = new Date("2026-12-29T17:00:00Z");
const on = (day: string, status = "scheduled") => ({ startTime: new Date(`${day}T14:00:00Z`), endTime: new Date(`${day}T16:00:00Z`), status });
const undated = (status = "scheduled") => ({ ...NO_DATE, status });
const job = (appointments: (ReturnType<typeof on> | ReturnType<typeof undated>)[], dates: [string, string] | null = null) => ({
  type: "one_off", status: "scheduled", appointments,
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

test("a job that never had a visit is never late", () => {
  assert.equal(status([], ["2026-12-08", "2026-12-09"]), "action_required");
  assert.equal(status([], ["2026-12-28", "2026-12-30"]), "today");
  assert.equal(status([], ["2026-12-30", "2026-12-31"]), "upcoming");
  assert.equal(status([]), "unscheduled");
  const asNeeded = (...dates: [string, string]) => jobListStatus({ ...job([], dates), type: "recurring" }, now);
  assert.equal(asNeeded("2026-12-28", "2027-06-30"), "ongoing");
  assert.equal(asNeeded("2026-12-29", "2027-06-30"), "today");
  assert.equal(asNeeded("2026-12-08", "2026-12-09"), "action_required");
});

test("the date in the list comes from visits that have one", () => {
  assert.equal(jobListDate(job([undated(), on("2026-12-30")]))?.toISOString(), "2026-12-30T14:00:00.000Z");
  assert.equal(jobListDate(job([undated()])), null);
});

test("a customer is archived whatever work they have", () => {
  assert.equal(customerStatus({ archivedAt: null }, 0), "lead");
  assert.equal(customerStatus({ archivedAt: null }, 2), "active");
  assert.equal(customerStatus({ archivedAt: new Date() }, 2), "archived");
});

test("only an open recurring job is ending within 30 days", () => {
  const now = new Date("2026-12-30T17:00:00Z");
  const job = (end: string | null, over = {}) => ({ type: "recurring", status: "scheduled", scheduledEnd: end ? new Date(end) : null, ...over });
  assert.equal(jobEndsSoon(job("2026-12-30T14:00:00Z"), now), true, "today, also once it's past the hour");
  assert.equal(jobEndsSoon(job("2027-01-30T04:59:00Z"), now), true, "the 30th day, in Eastern time");
  assert.equal(jobEndsSoon(job("2027-01-30T05:00:00Z"), now), false);
  assert.equal(jobEndsSoon(job("2026-12-29T14:00:00Z"), now), false);
  assert.equal(jobEndsSoon(job(null), now), false);
  assert.equal(jobEndsSoon(job("2027-01-05T14:00:00Z", { type: "one_off" }), now), false);
  assert.equal(jobEndsSoon(job("2027-01-05T14:00:00Z", { status: "closed" }), now), false);
});

test("a request's status follows from its assessment until it's converted or archived", () => {
  const of = (assessment: { startTime: Date | null; endTime: Date | null } | null, completedAt: Date | null = null, status = "new") =>
    requestListStatus({ status, assessment: assessment && { ...assessment, completedAt } }, now);
  assert.equal(of(null), "new");
  assert.equal(of(NO_DATE), "unscheduled");
  assert.equal(of(on("2026-12-28")), "overdue");
  assert.equal(of(on("2026-12-29")), "today");
  assert.equal(of(on("2026-12-30")), "upcoming");
  assert.equal(of(on("2026-12-28"), now), "assessment_completed");
  assert.equal(of(on("2026-12-28"), null, "converted"), "converted");
  assert.equal(of(on("2026-12-28"), null, "archived"), "archived");
  // It ran late into the evening, Eastern: still that day's until midnight.
  assert.equal(requestListStatus({ status: "new", assessment: { ...on("2026-12-29"), completedAt: null } }, new Date("2026-12-30T04:59:00Z")), "today");
});
