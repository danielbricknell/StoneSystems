// A recurring job's schedule, as on Jobber's job form: what day its visits
// start, how they repeat and when they end. Only dates: no database.

import { addCalendarDays, addCalendarMonths, calendarDayOfMonth, calendarDaysBetween, daysInCalendarMonth, formatCalendarDate, isDateString, startOfCalendarWeek } from "./time";
import { readVisitTimes, type VisitTimes } from "./visits";

export const REPEAT_UNITS = ["day", "week", "month", "year"] as const;
export type RepeatUnit = (typeof REPEAT_UNITS)[number];

export type VisitSchedule = {
  start: string; // "YYYY-MM-DD"
  times: { start: string; end: string } | null; // "HH:MM"; null = Anytime
  /** null = "As needed": no visits are made, they're added one by one. */
  repeat: { every: number; unit: RepeatUnit; weekdays: number[] } | null; // weekdays: 0 = Sunday, only for weeks
  last: string; // the last day a visit can be on
};

// A schedule needs an end that makes sense; far more than anyone plans ahead.
export const RECURRENCE_LIMITS = { every: 99, duration: 999, visits: 750 } as const;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekdayOf = (day: string) => calendarDaysBetween(startOfCalendarWeek(day), day);

/** The same day of the month, or the month's last day when it's too short. */
function monthsLater(day: string, months: number): string {
  const first = addCalendarMonths(day, months);
  return `${first.slice(0, 8)}${String(Math.min(calendarDayOfMonth(day), daysInCalendarMonth(first))).padStart(2, "0")}`;
}

/** The last day of a schedule that runs for this long: 1 week from a Monday ends on Sunday. */
export function lastDayAfter(start: string, count: number, unit: RepeatUnit): string {
  const next =
    unit === "day" ? addCalendarDays(start, count) : unit === "week" ? addCalendarDays(start, count * 7) : monthsLater(start, unit === "month" ? count : count * 12);
  return addCalendarDays(next, -1);
}

/** The days it has a visit on, at most `limit` of them. */
export function visitDays({ start, repeat, last }: Pick<VisitSchedule, "start" | "repeat" | "last">, limit = RECURRENCE_LIMITS.visits + 1): string[] {
  if (!repeat) return [];
  const { every, unit } = repeat;
  const weekdays = repeat.weekdays.length > 0 ? [...repeat.weekdays].sort((a, b) => a - b) : [weekdayOf(start)];
  const days: string[] = [];
  for (let i = 0; days.length < limit; i++) {
    const group =
      unit === "day"
        ? [addCalendarDays(start, i * every)]
        : unit === "week"
          ? weekdays.map((weekday) => addCalendarDays(startOfCalendarWeek(start), i * every * 7 + weekday))
          : [monthsLater(start, i * every * (unit === "year" ? 12 : 1))];
    if (group[0]! > last) break;
    days.push(...group.filter((day) => day >= start && day <= last));
  }
  return days.slice(0, limit);
}

/** When the visit on `day` is. */
export function timesOn(day: string, times: VisitSchedule["times"]): VisitTimes {
  const read = times ? readVisitTimes(`${day}T${times.start}`, `${day}T${times.end}`, false) : readVisitTimes(day, null, true);
  if (typeof read === "string") throw new Error("A visit has to end after it starts");
  return read;
}

const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};
const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** "Every 2 weeks on Monday and Friday", "Monthly on the 30th", "As needed" */
export function describeRepeat({ start, repeat }: Pick<VisitSchedule, "start" | "repeat">): string {
  if (!repeat) return "As needed";
  const { every, unit } = repeat;
  const often = every === 1 ? { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" }[unit] : `Every ${every} ${unit}s`;
  if (unit === "day") return often;
  if (unit === "week") {
    const days = repeat.weekdays.length > 0 ? [...repeat.weekdays].sort((a, b) => a - b) : [weekdayOf(start)];
    return `${often} on ${list(days.map((day) => WEEKDAYS[day]!))}`;
  }
  return `${often} on ${unit === "month" ? `the ${ordinal(calendarDayOfMonth(start))}` : formatCalendarDate(start, { month: "long", day: "numeric" })}`;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const whole = (value: unknown, max: number) => (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max ? (value as number) : null);

/** A schedule from the form or the database, or why it isn't one. */
export function readVisitSchedule(raw: unknown): VisitSchedule | "missing" | "times" | "end" | "none" | "many" {
  if (!raw || typeof raw !== "object") return "missing";
  const { start, times, repeat, last } = raw as Record<string, any>;
  if (!isDateString(start) || !isDateString(last)) return "missing";
  if (last < start) return "end";
  if (times !== null && (!TIME.test(times?.start) || !TIME.test(times?.end))) return "missing";
  if (times && times.end <= times.start) return "times";
  const clean = { start, last, times: times ? { start: times.start as string, end: times.end as string } : null };
  if (repeat === null) return { ...clean, repeat };
  const every = whole(repeat?.every, RECURRENCE_LIMITS.every);
  if (!every || !REPEAT_UNITS.includes(repeat.unit)) return "missing";
  const weekdays: number[] =
    repeat.unit === "week" && Array.isArray(repeat.weekdays) ? Array.from(new Set<number>(repeat.weekdays)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  const schedule = { ...clean, repeat: { every, unit: repeat.unit as RepeatUnit, weekdays: weekdays.sort((a, b) => a - b) } };
  const { length } = visitDays(schedule);
  return length === 0 ? "none" : length > RECURRENCE_LIMITS.visits ? "many" : schedule;
}

/** What's stored on a job; null when it has none. */
export function storedSchedule(raw: unknown): VisitSchedule | null {
  const read = readVisitSchedule(raw);
  return typeof read === "string" ? null : read;
}

export const SCHEDULE_PROBLEMS: Record<string, string> = {
  missing: "The schedule needs a start date, times and an end.",
  times: "A visit has to end after it starts.",
  end: "The schedule has to end after it starts.",
  none: "There's no visit between the start and the end of this schedule.",
  many: `That's more than ${RECURRENCE_LIMITS.visits} visits. End the schedule sooner.`,
};

// ---- Changing the visits of a job that has some -------------------------------------

type Existing = { id: string; day: string | null; done: boolean };

/**
 * "Update Incomplete Visits". Completed visits stay, and so do ones without a
 * date. The schedule carries on after the last completed visit: open visits on
 * its days are kept (`update`), others go, and missing ones are made. An open
 * visit from before the last completed one keeps its day; it's still to be done.
 */
export function planVisits(schedule: VisitSchedule, visits: Existing[]) {
  const after = visits.reduce((latest, v) => (v.done && v.day && v.day > latest ? v.day : latest), "");
  const wanted = new Set(visitDays(schedule).filter((day) => day > after));
  const update: { id: string; day: string }[] = [];
  const remove: string[] = [];
  for (const visit of visits) {
    if (visit.done || !visit.day) continue;
    if (visit.day <= after || wanted.delete(visit.day)) update.push({ id: visit.id, day: visit.day });
    else remove.push(visit.id);
  }
  return { update, remove, create: [...wanted] };
}
