// Run: npx tsx --test lib/*.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { countTasks, firstDue, groupTasks, keptDay, nextDue, readChecklist, taskProblem, whenDue } from "./tasks";

test("a repeating task goes to its next date after today", () => {
  const weekly = (dueOn: string, today: string) => nextDue({ repeats: "weekly", dueOn, day: 1 }, today);
  assert.equal(weekly("2027-01-01", "2027-01-01"), "2027-01-08");
  assert.equal(weekly("2026-12-04", "2027-01-01"), "2027-01-08"); // weeks late: same weekday, not today
  assert.equal(weekly("2026-12-03", "2027-01-01"), "2027-01-07");
  assert.equal(weekly("2027-01-05", "2027-01-01"), "2027-01-12"); // done early
  assert.equal(weekly("2027-03-10", "2027-03-10"), "2027-03-17"); // across the clock change
});

test("a monthly task keeps its day, or the last one of a shorter month", () => {
  const monthly = (dueOn: string, day: number, today = dueOn) => nextDue({ repeats: "monthly", dueOn, day }, today);
  assert.equal(monthly("2027-01-31", 31), "2027-02-28");
  assert.equal(monthly("2027-02-28", 31), "2027-03-31");
  assert.equal(monthly("2028-01-30", 30), "2028-02-29");
  assert.equal(monthly("2026-12-15", 15), "2027-01-15");
  assert.equal(monthly("2026-09-15", 15, "2027-01-15"), "2027-02-15");
});

test("an automatic task is first due a week ahead, or when its day comes round", () => {
  assert.equal(firstDue({ repeats: "weekly", day: 1 }, "2026-12-28"), "2027-01-04");
  assert.equal(firstDue({ repeats: "monthly", day: 15 }, "2027-01-10"), "2027-01-15");
  assert.equal(firstDue({ repeats: "monthly", day: 15 }, "2027-01-15"), "2027-01-15");
  assert.equal(firstDue({ repeats: "monthly", day: 15 }, "2027-01-16"), "2027-02-15");
  assert.equal(firstDue({ repeats: "monthly", day: 31 }, "2027-02-10"), "2027-02-28");
});

test("the day of the month only changes with the due date or the repeat", () => {
  const before = { repeats: "monthly" as const, dueOn: "2027-02-28", day: 31 };
  assert.equal(keptDay(before, { repeats: "monthly", dueOn: "2027-02-28" }), 31);
  assert.equal(keptDay(before, { repeats: "monthly", dueOn: "2027-02-20" }), 20);
  assert.equal(keptDay({ ...before, repeats: "weekly" }, { repeats: "monthly", dueOn: "2027-02-28" }), 28);
});

test("groups and counts", () => {
  const task = (title: string, dueOn: string, doneDay?: number) => ({
    title,
    dueOn,
    done: !!doneDay,
    lastDoneAt: doneDay ? new Date(Date.UTC(2027, 0, doneDay)) : null,
  });
  const today = "2027-01-10";
  const tasks = [
    task("later", "2027-01-18"),
    task("week", "2027-01-17"),
    task("b", today),
    task("a", today),
    task("late", "2027-01-09"),
    task("done first", "2027-01-01", 2),
    task("done last", "2027-01-01", 9),
  ];
  assert.deepEqual(
    groupTasks(tasks, today).map((g) => [g.title, ...g.tasks.map((t) => t.title)]),
    [["Overdue", "late"], ["Today", "a", "b"], ["Next 7 days", "week"], ["Later", "later"], ["Completed", "done last", "done first"]],
  );
  assert.deepEqual(countTasks(tasks, today), { open: 5, today: 2, overdue: 1 });
  assert.equal(whenDue("2027-01-09", today), "1 day overdue, was due Sat, Jan 9");
  assert.equal(whenDue(today, today), "Due today");
  assert.equal(whenDue("2028-01-01", today), "Due Sat, Jan 1, 2028");
});

test("what's typed", () => {
  assert.deepEqual(readChecklist(" Oil \r\n\n Lights\nOil"), ["Oil", "Lights"]);
  const input = { title: "Wash", instructions: null, repeats: "never" as const, dueOn: "2027-01-01", checklist: [] };
  assert.equal(taskProblem(input), null);
  assert.match(taskProblem({ ...input, title: " " })!, /title/);
  assert.match(taskProblem({ ...input, dueOn: "2027-02-30" })!, /due date/);
  assert.match(taskProblem({ ...input, checklist: Array.from({ length: 101 }, String) })!, /100/);
});
