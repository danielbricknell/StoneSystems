// When tasks are due and what's on their checklists (Employee Hub). No
// database here, so the browser and the tests can use it.

import { addCalendarDays, addCalendarMonths, calendarDayOfMonth, calendarDaysBetween, daysInCalendarMonth, formatCalendarDate, isDateString } from "./time";

export const REPEATS = ["never", "weekly", "monthly"] as const;
export type Repeat = (typeof REPEATS)[number];
export const REPEAT_LABELS: Record<Repeat, string> = { never: "Never", weekly: "Weekly", monthly: "Monthly" };
export const isRepeat = (value: unknown): value is Repeat => REPEATS.includes(value as Repeat);

export const UNDO_MINUTES = 10;
export const MAX_ITEMS = 100;
const COMPLETED_SHOWN = 15;

type Timing = { repeats: Repeat; dueOn: string; day: number };

/** That day of the month `month` is in, or its last day when it's shorter. */
const onDay = (month: string, day: number): string => `${month.slice(0, 8)}${String(Math.min(day, daysInCalendarMonth(month))).padStart(2, "0")}`;

/** The next date after today. It always moves at least once, so one done early isn't due again. */
export function nextDue({ repeats, dueOn, day }: Timing, today: string): string {
  let next = dueOn;
  do next = repeats === "weekly" ? addCalendarDays(next, 7) : onDay(addCalendarMonths(next, 1), day);
  while (next <= today);
  return next;
}

/** When an automatic task is first due: a week ahead, or the next time its day comes round. */
export function firstDue({ repeats, day }: { repeats: Repeat; day: number }, today: string): string {
  if (repeats === "weekly") return addCalendarDays(today, 7);
  const thisMonth = onDay(today, day);
  return thisMonth >= today ? thisMonth : onDay(addCalendarMonths(today, 1), day);
}

/** A thing to tick. `key` is what's kept: the text, or the tool's id. */
export type Item = { key: string; text: string; truck?: string };

/** One per line, each once. */
export const readChecklist = (text: string | null): string[] =>
  Array.from(new Set((text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean)));

export type TaskInput = { title: string; instructions: string | null; repeats: Repeat; dueOn: string; checklist: string[] };

export function textProblem({ title, checklist }: { title: string; checklist: string[] }): string | null {
  if (!title.trim()) return "Enter a title.";
  return checklist.length > MAX_ITEMS ? `A checklist can have up to ${MAX_ITEMS} lines.` : null;
}

export const taskProblem = (input: TaskInput): string | null => textProblem(input) ?? (isDateString(input.dueOn) ? null : "Choose a due date.");

type Listed = { title: string; dueOn: string; done: boolean; lastDoneAt: Date | null };

/** As they're shown: what's late first, and the last completed one-time ones at the end. */
export function groupTasks<T extends Listed>(tasks: T[], today: string): { title: string; overdue?: boolean; tasks: T[] }[] {
  const week = addCalendarDays(today, 7);
  const open = tasks.filter((t) => !t.done).sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title));
  const done = tasks.filter((t) => t.done).sort((a, b) => (b.lastDoneAt?.getTime() ?? 0) - (a.lastDoneAt?.getTime() ?? 0));
  return [
    { title: "Overdue", overdue: true, tasks: open.filter((t) => t.dueOn < today) },
    { title: "Today", tasks: open.filter((t) => t.dueOn === today) },
    { title: "Next 7 days", tasks: open.filter((t) => t.dueOn > today && t.dueOn <= week) },
    { title: "Later", tasks: open.filter((t) => t.dueOn > week) },
    { title: "Completed", tasks: done.slice(0, COMPLETED_SHOWN) },
  ].filter((group) => group.tasks.length > 0);
}

export function countTasks(tasks: { dueOn: string; done: boolean }[], today: string): { open: number; today: number; overdue: number } {
  const open = tasks.filter((t) => !t.done);
  return { open: open.length, today: open.filter((t) => t.dueOn === today).length, overdue: open.filter((t) => t.dueOn < today).length };
}

/** "Sat, Jan 2", with the year when it isn't this year. */
export const dueLabel = (day: string, today: string): string =>
  formatCalendarDate(day, { weekday: "short", month: "short", day: "numeric", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });

/** "3 days overdue, was due Tue, Dec 29" */
export function whenDue(day: string, today: string): string {
  const late = calendarDaysBetween(day, today);
  if (late === 0) return "Due today";
  return late > 0 ? `${late} ${late === 1 ? "day" : "days"} overdue, was due ${dueLabel(day, today)}` : `Due ${dueLabel(day, today)}`;
}

/** The day a monthly task keeps to, after its due date or how it repeats was changed. */
export const keptDay = (before: Timing, after: { repeats: Repeat; dueOn: string }): number =>
  before.dueOn === after.dueOn && before.repeats === after.repeats ? before.day : calendarDayOfMonth(after.dueOn);
