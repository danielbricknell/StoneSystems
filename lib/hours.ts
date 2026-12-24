// Hours worked, for Timesheets and job costing.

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
