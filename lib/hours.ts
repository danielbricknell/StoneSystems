// Hours worked, for Timesheets and job costing.

import { isBreak } from "./time-work";

type Timed = { clockIn: Date; clockOut: Date | null; breakMinutes: number | null };

/** Minutes worked by an entry, breaks taken off (0 while still clocked in). */
export function workedMinutes(entry: Timed) {
  if (!entry.clockOut) return 0;
  const raw = Math.round((entry.clockOut.getTime() - entry.clockIn.getTime()) / 60000) - (entry.breakMinutes ?? 0);
  return Math.max(0, raw);
}

/** The same to the second, for reports that add up many entries. Shown rounded. */
export function exactMinutes(entry: Timed) {
  if (!entry.clockOut) return 0;
  return Math.max(0, (entry.clockOut.getTime() - entry.clockIn.getTime()) / 60000 - (entry.breakMinutes ?? 0));
}

/** What counts as hours worked, as in Jobber: without breaks, added up to the second and rounded once. */
export function regularMinutes(entries: (Timed & { category: string | null })[]): number {
  return Math.round(entries.reduce((sum, entry) => sum + (isBreak(entry) ? 0 : exactMinutes(entry)), 0));
}

/** Time clocked in as a break, and breaks taken off other entries. */
export function unpaidMinutes(entries: (Timed & { category: string | null })[]): number {
  return Math.round(
    entries.reduce((sum, entry) => sum + (isBreak(entry) ? exactMinutes(entry) : 0) + (entry.clockOut ? entry.breakMinutes ?? 0 : 0), 0),
  );
}

/** "25h 33m" */
export function formatHoursMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
