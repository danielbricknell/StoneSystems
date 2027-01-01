// The date ranges Jobber offers on its reports, in Eastern calendar days.

import {
  addCalendarDays,
  addCalendarMonths,
  businessDateString,
  isDateString,
  startOfBusinessDay,
  startOfCalendarMonth,
  startOfCalendarWeek,
} from "../time";

export const RANGES = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "week", label: "This week" },
  { value: "lastweek", label: "Last week" },
  { value: "last30", label: "Last 30 days" },
  { value: "last90", label: "Last 90 days" },
  { value: "month", label: "This month" },
  { value: "lastmonth", label: "Last month" },
  { value: "year", label: "This year" },
  { value: "last12", label: "Last 12 months" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom range" },
] as const;

export const DEFAULT_RANGE = "last30";

/** First and last day, both included; null is open-ended. */
export type Range = { from: string | null; to: string | null };

export function rangeFor(
  name: string,
  from: string,
  to: string,
  weekStartsOn: "sunday" | "monday",
  today = businessDateString(),
): Range {
  const week = startOfCalendarWeek(today, weekStartsOn);
  const month = startOfCalendarMonth(today);
  switch (name) {
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: addCalendarDays(today, -1), to: addCalendarDays(today, -1) };
    case "week":
      return { from: week, to: addCalendarDays(week, 6) };
    case "lastweek":
      return { from: addCalendarDays(week, -7), to: addCalendarDays(week, -1) };
    case "last90":
      return { from: addCalendarDays(today, -90), to: today };
    case "month":
      return { from: month, to: addCalendarDays(addCalendarMonths(month, 1), -1) };
    case "lastmonth":
      return { from: addCalendarMonths(month, -1), to: addCalendarDays(month, -1) };
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case "last12":
      // A year ago tomorrow: twelve whole months up to today.
      return { from: addCalendarDays(yearBefore(today), 1), to: today };
    case "all":
      return { from: null, to: null };
    case "custom": {
      const a = isDateString(from) ? from : null;
      const b = isDateString(to) ? to : null;
      return a && b && a > b ? { from: b, to: a } : { from: a, to: b };
    }
    default:
      return { from: addCalendarDays(today, -30), to: today };
  }
}

function yearBefore(day: string): string {
  const year = Number(day.slice(0, 4)) - 1;
  const same = `${year}${day.slice(4)}`;
  return isDateString(same) ? same : `${year}-02-28`; // from February 29
}

export const inRange = (day: string, { from, to }: Range): boolean => (!from || day >= from) && (!to || day <= to);

/** For a database column holding an instant. */
export const instantsIn = ({ from, to }: Range) => ({
  ...(from ? { gte: startOfBusinessDay(from) } : {}),
  ...(to ? { lt: startOfBusinessDay(addCalendarDays(to, 1)) } : {}),
});

/** For a database column holding an Eastern "YYYY-MM-DD". */
export const daysIn = ({ from, to }: Range) => ({ ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) });
