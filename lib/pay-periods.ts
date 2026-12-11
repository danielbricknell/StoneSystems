// Pay periods (Timesheets → Pay period), worked out from the Timesheets
// setting. All dates are Eastern calendar dates ("YYYY-MM-DD"); a time entry
// belongs to the period containing the Eastern date it was clocked in.

import type { PayPeriodSettings } from "./settings";
import {
  addCalendarDays,
  businessDateString,
  calendarDayOfMonth,
  calendarDaysBetween,
  daysInCalendarMonth,
  formatCalendarDate,
  startOfBusinessDay,
} from "./time";

export type PayPeriodRange = { start: string; end: string };

export type PayPeriodStatus = "in_progress" | "ready" | "approved";

export const PAY_PERIOD_STATUS_LABELS: Record<PayPeriodStatus, string> = {
  in_progress: "In progress",
  ready: "Ready to process",
  approved: "Approved",
};

export const PAY_PERIOD_STATUS_BADGES: Record<PayPeriodStatus, string> = {
  in_progress: "badge badge-warning",
  ready: "badge badge-info",
  approved: "badge badge-success",
};

/** The pay period containing `day`. */
export function payPeriodContaining(day: string, settings: PayPeriodSettings): PayPeriodRange {
  if (settings.frequency === "semimonthly") {
    const month = day.slice(0, 8); // "YYYY-MM-"
    return calendarDayOfMonth(day) <= 15
      ? { start: `${month}01`, end: `${month}15` }
      : { start: `${month}16`, end: `${month}${daysInCalendarMonth(day)}` };
  }
  const length = settings.frequency === "weekly" ? 7 : 14;
  const periodsSince = Math.floor(calendarDaysBetween(settings.startsOn, day) / length);
  const start = addCalendarDays(settings.startsOn, periodsSince * length);
  return { start, end: addCalendarDays(start, length - 1) };
}

/** The period before `period`. */
export function previousPayPeriod(period: PayPeriodRange, settings: PayPeriodSettings): PayPeriodRange {
  return payPeriodContaining(addCalendarDays(period.start, -1), settings);
}

/** The current period and the `count - 1` before it, newest first. */
export function recentPayPeriods(settings: PayPeriodSettings, count: number): PayPeriodRange[] {
  const periods = [payPeriodContaining(businessDateString(), settings)];
  while (periods.length < count) periods.push(previousPayPeriod(periods[periods.length - 1], settings));
  return periods;
}

/** As in Jobber, a period can be approved from its last day on. */
export function payPeriodCanBeApproved(period: PayPeriodRange): boolean {
  return businessDateString() >= period.end;
}

/** Instants bounding the period: [from, to). */
export function payPeriodInstants(period: PayPeriodRange): { from: Date; to: Date } {
  return { from: startOfBusinessDay(period.start), to: startOfBusinessDay(addCalendarDays(period.end, 1)) };
}

/** Every day of the period, in order. */
export function payPeriodDays(period: PayPeriodRange): string[] {
  const days: string[] = [];
  for (let day = period.start; day <= period.end; day = addCalendarDays(day, 1)) days.push(day);
  return days;
}

/** "December 1 – 15, 2026", "November 29 – December 12, 2026", "December 27, 2026 – January 9, 2027". */
export function formatPayPeriod(period: PayPeriodRange): string {
  const sameYear = period.start.slice(0, 4) === period.end.slice(0, 4);
  const sameMonth = sameYear && period.start.slice(5, 7) === period.end.slice(5, 7);
  const year = period.end.slice(0, 4);
  const startText = formatCalendarDate(period.start, {
    month: "long",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  const endText = sameMonth
    ? String(calendarDayOfMonth(period.end))
    : formatCalendarDate(period.end, { month: "long", day: "numeric" });
  return `${startText} – ${endText}, ${year}`;
}

export function payPeriodStatus(
  period: PayPeriodRange,
  approved: boolean,
  pendingEntries: number,
): PayPeriodStatus {
  if (approved && pendingEntries === 0) return "approved";
  return payPeriodCanBeApproved(period) ? "ready" : "in_progress";
}

/** Minutes worked by an entry, breaks taken off (0 while still clocked in). */
export function workedMinutes(entry: { clockIn: Date; clockOut: Date | null; breakMinutes: number | null }) {
  if (!entry.clockOut) return 0;
  const raw = Math.round((entry.clockOut.getTime() - entry.clockIn.getTime()) / 60000) - (entry.breakMinutes ?? 0);
  return Math.max(0, raw);
}

/** "25h 33m" */
export function formatHoursMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** "4.85 hrs" */
export function formatDecimalHours(minutes: number): string {
  return `${(minutes / 60).toFixed(2)} hrs`;
}
