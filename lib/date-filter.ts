// The "Date" filter on lists, after Jobber's presets. Eastern time.
import { addCalendarDays, addCalendarMonths, businessDateString, startOfBusinessDay, startOfCalendarMonth } from "./time";

export const DATE_FILTERS = [
  { value: "", label: "All" },
  { value: "today", label: "Today" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "month", label: "This month" },
  { value: "lastmonth", label: "Last month" },
  { value: "year", label: "This year" },
];

/** True when `date` is in the chosen range; an unknown filter means "All". */
export function inDateFilter(date: Date, filter: string, today = businessDateString()): boolean {
  const month = startOfCalendarMonth(today);
  const ranges: Record<string, [string, string | null]> = {
    today: [today, null],
    last7: [addCalendarDays(today, -7), null],
    last30: [addCalendarDays(today, -30), null],
    month: [month, null],
    lastmonth: [addCalendarMonths(month, -1), month],
    year: [`${today.slice(0, 4)}-01-01`, null],
  };
  const range = ranges[filter];
  if (!range) return true;
  return date >= startOfBusinessDay(range[0]) && (range[1] === null || date < startOfBusinessDay(range[1]));
}
