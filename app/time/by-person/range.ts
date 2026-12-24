import { getSetting } from "@/lib/settings";
import {
  addCalendarDays,
  addCalendarMonths,
  businessDateString,
  isDateString,
  startOfBusinessDay,
  startOfCalendarMonth,
  startOfCalendarWeek,
} from "@/lib/time";

export type DateRange = { from: string; to: string };

/** The ranges offered as buttons. Weeks start on the day set in Settings → Schedule. */
export async function quickRanges(): Promise<(DateRange & { label: string })[]> {
  const today = businessDateString();
  const { weekStartsOn } = await getSetting("schedule.view");
  const week = startOfCalendarWeek(today, weekStartsOn);
  const month = startOfCalendarMonth(today);
  return [
    { label: "This week", from: week, to: addCalendarDays(week, 6) },
    { label: "Last week", from: addCalendarDays(week, -7), to: addCalendarDays(week, -1) },
    { label: "This month", from: month, to: addCalendarDays(addCalendarMonths(month, 1), -1) },
    { label: "Last month", from: addCalendarMonths(month, -1), to: addCalendarDays(month, -1) },
  ];
}

/** The dates asked for, the right way round. A missing one falls back to `fallback`. */
export function readRange(from: string, to: string, fallback: DateRange): DateRange {
  if (!isDateString(from) && !isDateString(to)) return { from: fallback.from, to: fallback.to };
  const a = isDateString(from) ? from : to;
  const b = isDateString(to) ? to : from;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** Matches entries clocked in on those Eastern days. */
export function clockedInDuring({ from, to }: DateRange) {
  return { gte: startOfBusinessDay(from), lt: startOfBusinessDay(addCalendarDays(to, 1)) };
}
