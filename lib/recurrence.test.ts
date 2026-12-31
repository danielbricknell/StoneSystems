import assert from "node:assert/strict";
import { test } from "node:test";
import { describeRepeat, lastDayAfter, planVisits, readVisitSchedule, timesOn, visitDays, type VisitSchedule } from "./recurrence";

const repeat = (every: number, unit: "day" | "week" | "month" | "year", weekdays: number[] = []) => ({ every, unit, weekdays });
const days = (start: string, last: string, r: VisitSchedule["repeat"]) => visitDays({ start, last, repeat: r });

test("Jobber's own example: weekly for 6 months from Dec 30, 2026", () => {
  const found = days("2026-12-30", lastDayAfter("2026-12-30", 6, "month"), repeat(1, "week"));
  assert.deepEqual([found.length, found[0], found.at(-1)], [26, "2026-12-30", "2027-06-23"]);
});

test("the end of a schedule", () => {
  assert.equal(lastDayAfter("2027-01-04", 1, "week"), "2027-01-10");
  assert.equal(lastDayAfter("2027-01-04", 3, "day"), "2027-01-06");
  assert.equal(lastDayAfter("2027-01-31", 1, "month"), "2027-02-27");
  assert.equal(lastDayAfter("2027-01-04", 1, "year"), "2028-01-03");
  // On a chosen date: that day still counts.
  assert.deepEqual(days("2027-01-04", "2027-01-06", repeat(1, "day")), ["2027-01-04", "2027-01-05", "2027-01-06"]);
});

test("chosen weekdays, from the first one on or after the start", () => {
  assert.deepEqual(days("2027-01-06", "2027-01-31", repeat(2, "week", [5, 1])), ["2027-01-08", "2027-01-18", "2027-01-22"]);
});

test("a month without that day has it on its last day", () => {
  assert.deepEqual(days("2027-01-31", "2027-04-30", repeat(1, "month")), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  assert.deepEqual(days("2028-02-29", "2030-03-01", repeat(1, "year")), ["2028-02-29", "2029-02-28", "2030-02-28"]);
});

test("as needed has no visits", () => assert.deepEqual(days("2027-01-01", "2027-12-31", null), []));

test("visits keep their Eastern hours when the clock changes", () => {
  const at = { start: "09:00", end: "11:00" };
  assert.equal(timesOn("2027-03-12", at).startTime.toISOString(), "2027-03-12T14:00:00.000Z");
  assert.equal(timesOn("2027-03-15", at).startTime.toISOString(), "2027-03-15T13:00:00.000Z");
  assert.equal(timesOn("2027-03-15", null).allDay, true);
});

test("in words", () => {
  const say = (start: string, r: VisitSchedule["repeat"]) => describeRepeat({ start, repeat: r });
  assert.equal(say("2026-12-30", repeat(1, "week")), "Weekly on Wednesday");
  assert.equal(say("2026-12-30", repeat(2, "week", [5, 1, 3])), "Every 2 weeks on Monday, Wednesday and Friday");
  assert.equal(say("2026-12-22", repeat(1, "month")), "Monthly on the 22nd");
  assert.equal(say("2026-12-12", repeat(3, "month")), "Every 3 months on the 12th");
  assert.equal(say("2026-12-30", repeat(1, "year")), "Yearly on December 30");
  assert.equal(say("2026-12-30", repeat(1, "day")), "Daily");
  assert.equal(say("2026-12-30", null), "As needed");
});

test("a schedule that can't be", () => {
  const good = { start: "2027-01-04", last: "2027-02-04", times: { start: "09:00", end: "10:00" }, repeat: repeat(1, "week") };
  assert.deepEqual(readVisitSchedule(good), good);
  assert.equal(readVisitSchedule(null), "missing");
  assert.equal(readVisitSchedule({ ...good, start: "2027-02-30" }), "missing");
  assert.equal(readVisitSchedule({ ...good, repeat: repeat(0, "week") }), "missing");
  assert.equal(readVisitSchedule({ ...good, last: "2027-01-03" }), "end");
  assert.equal(readVisitSchedule({ ...good, times: { start: "10:00", end: "09:00" } }), "times");
  assert.equal(readVisitSchedule({ ...good, last: "2027-01-04", repeat: repeat(1, "week", [2]) }), "none");
  assert.equal(readVisitSchedule({ ...good, last: "2047-01-04", repeat: repeat(1, "day") }), "many");
  assert.deepEqual(readVisitSchedule({ ...good, repeat: null }), { ...good, repeat: null });
});

test("updating the incomplete visits", () => {
  const schedule: VisitSchedule = { start: "2027-01-04", last: "2027-02-07", times: null, repeat: repeat(1, "week") }; // Mondays: 4, 11, 18, 25, 1
  const plan = planVisits(schedule, [
    { id: "late", day: "2027-01-04", done: false },
    { id: "done", day: "2027-01-12", done: true }, // moved to the Tuesday
    { id: "kept", day: "2027-01-18", done: false },
    { id: "moved", day: "2027-01-26", done: false },
    { id: "undated", day: null, done: false },
  ]);
  assert.deepEqual(plan, {
    update: [{ id: "late", day: "2027-01-04" }, { id: "kept", day: "2027-01-18" }],
    remove: ["moved"],
    create: ["2027-01-25", "2027-02-01"],
  });
  // Two on one day: one is enough.
  assert.deepEqual(planVisits(schedule, [{ id: "a", day: "2027-01-04", done: false }, { id: "b", day: "2027-01-04", done: false }]).remove, ["b"]);
  // As needed: nothing is planned any more.
  assert.deepEqual(planVisits({ ...schedule, repeat: null }, [{ id: "a", day: "2027-01-04", done: false }]), { update: [], remove: ["a"], create: [] });
});
