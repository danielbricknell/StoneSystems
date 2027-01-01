// Run: npx tsx --test lib/*.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { readVisitTimes, shiftVisit, usualHours, visitHours, visitStartLines, visitWhen, visitWhenLines, type VisitTimes } from "./visits";
import { visitIsLate } from "./work-status";

const read = (start: string | null, end: string | null, anytime = false) =>
  readVisitTimes(start, end, anytime) as VisitTimes;

test("times are read as Eastern", () => {
  const visit = read("2026-12-30T09:00", "2026-12-30T17:00");
  assert.equal(visit.startTime.toISOString(), "2026-12-30T14:00:00.000Z");
  assert.equal(visitHours(visit).replace(/\s/g, " "), "9:00 AM – 5:00 PM");
});

test("missing and backwards times are refused", () => {
  assert.equal(readVisitTimes("2026-12-30T09:00", null, false), "missing");
  assert.equal(readVisitTimes(null, null, true), "missing");
  assert.equal(readVisitTimes("2026-12-30T09:00", "2026-12-30T09:00", false), "times");
  assert.equal(readVisitTimes("2026-12-30", "2026-12-29", true), "times");
});

test("Anytime covers the whole Eastern day, and the end date is optional", () => {
  const visit = read("2026-12-30", null, true);
  assert.equal(visit.startTime.toISOString(), "2026-12-30T05:00:00.000Z");
  assert.equal(visit.endTime.toISOString(), "2026-12-31T04:59:59.000Z");
  assert.equal(visitWhen(visit), "Dec 30, 2026, Anytime");
  assert.equal(visitWhen(read("2026-12-30", "2026-12-31", true)), "Dec 30, 2026 – Dec 31, 2026, Anytime");
});

test("an Anytime visit is late only from the next day", () => {
  const visit = { ...read("2026-12-30", null, true), status: "scheduled" };
  assert.equal(visitIsLate(visit, new Date("2026-12-31T04:59:59Z")), false);
  assert.equal(visitIsLate(visit, new Date("2026-12-31T05:00:00Z")), true);
});

test("moving keeps the Eastern time of day and the length across daylight saving", () => {
  const moved = shiftVisit(read("2027-03-13T09:00", "2027-03-13T17:00"), 1); // clocks change on the 14th
  assert.equal(moved.startTime.toISOString(), "2027-03-14T13:00:00.000Z");
  assert.equal(moved.endTime.getTime() - moved.startTime.getTime(), 8 * 3_600_000);
  assert.equal(shiftVisit(moved, 0, "10:15").startTime.toISOString(), "2027-03-14T14:15:00.000Z");
});

test("a moved Anytime visit stays Anytime, over the same number of days", () => {
  const moved = shiftVisit(read("2027-03-12", "2027-03-13", true), 1, "10:00");
  assert.equal(moved.allDay, true);
  assert.equal(moved.startTime.toISOString(), "2027-03-13T05:00:00.000Z");
  assert.equal(moved.endTime.toISOString(), "2027-03-15T03:59:59.000Z"); // summer time by then
});

test("usual hours come from Settings and stay within the day", () => {
  assert.deepEqual(usualHours({ visitStart: "08:00", visitMinutes: 120 }), { start: "08:00", end: "10:00" });
  assert.deepEqual(usualHours({ visitStart: "20:00", visitMinutes: 600 }), { start: "20:00", end: "23:59" });
});

test("in tables the date and the time are on two lines", () => {
  const none = { startTime: null, endTime: null, allDay: false };
  const day = read("2026-12-30T09:00", "2026-12-30T17:00", false);
  assert.deepEqual(visitWhenLines(day), { date: "Dec 30, 2026", time: "9:00 AM – 5:00 PM" });
  assert.deepEqual(visitStartLines(day), { date: "Dec 30, 2026", time: "9:00 AM" });
  const two = read("2026-12-30", "2026-12-31", true);
  assert.deepEqual(visitWhenLines(two), { date: "Dec 30, 2026 – Dec 31, 2026", time: "Anytime" });
  assert.deepEqual(visitStartLines(two), { date: "Dec 30, 2026", time: "Anytime" });
  assert.deepEqual(visitWhenLines(none), { date: "Unscheduled" });
  assert.deepEqual(visitStartLines(none), { date: "To be scheduled" });
});
