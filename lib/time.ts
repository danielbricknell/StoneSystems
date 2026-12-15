// Dates and times in the business's time zone.
//
// Rule (CLAUDE.md): everything in the app is shown and entered in US Eastern
// time (EST, or EDT during daylight saving), whatever time zone the server
// runs in (Vercel's is UTC). The one exception is offline mode on a phone,
// which uses the phone's own time zone.
//
// Dates are stored as exact instants (UTC) in the database; this module turns
// them into Eastern wall-clock dates and times, and turns what people type
// into date/time inputs (Eastern wall-clock) back into instants.

export const BUSINESS_TIME_ZONE = "America/New_York";

const LOCALE = "en-US";

function formatter(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: BUSINESS_TIME_ZONE, ...options });
}

/** "Dec 9, 2026, 3:57 PM" */
export function formatDateTime(date: Date | string): string {
  return formatter({ dateStyle: "medium", timeStyle: "short" }).format(new Date(date));
}

/** "Dec 9, 2026" */
export function formatDate(date: Date | string): string {
  return formatter({ dateStyle: "medium" }).format(new Date(date));
}

/** "3:57 PM" */
export function formatTime(date: Date | string): string {
  return formatter({ timeStyle: "short" }).format(new Date(date));
}

/** "Dec 9", with the year added when it isn't this year: "Dec 30, 2025". */
export function formatShortDate(date: Date | string): string {
  const d = new Date(date);
  const thisYear = businessDateString().slice(0, 4);
  const sameYear = businessDateString(d).slice(0, 4) === thisYear;
  return formatter({
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(d);
}

/** Any other layout, still in Eastern time. */
export function formatInZone(date: Date | string, options: Intl.DateTimeFormatOptions): string {
  return formatter(options).format(new Date(date));
}

// ---- Calendar dates ("YYYY-MM-DD") ---------------------------------------------

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** The Eastern calendar date of an instant, e.g. "2026-12-09". */
export function businessDateString(date: Date = new Date()): string {
  const parts = Object.fromEntries(
    formatter({ year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** True for a valid "YYYY-MM-DD". */
export function isDateString(value: string | undefined | null): value is string {
  if (!value) return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// Calendar arithmetic is done on UTC dates, which have no daylight saving,
// then turned back into "YYYY-MM-DD".
function toUtcDate(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function fromUtcDate(d: Date) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addCalendarDays(day: string, days: number): string {
  const d = toUtcDate(day);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtcDate(d);
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function calendarDaysBetween(from: string, to: string): number {
  return Math.round((toUtcDate(to).getTime() - toUtcDate(from).getTime()) / 86_400_000);
}

export function addCalendarMonths(day: string, months: number): string {
  const d = toUtcDate(day);
  return fromUtcDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)));
}

/** First day of the week containing `day`. */
export function startOfCalendarWeek(day: string, startsOn: "sunday" | "monday" = "sunday"): string {
  const weekday = toUtcDate(day).getUTCDay(); // 0 = Sunday
  if (startsOn === "sunday") return addCalendarDays(day, -weekday);
  return addCalendarDays(day, weekday === 0 ? -6 : 1 - weekday);
}

export function startOfCalendarMonth(day: string): string {
  return `${day.slice(0, 8)}01`;
}

export function daysInCalendarMonth(day: string): number {
  const d = toUtcDate(day);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

/** Day of the month (1–31) of a "YYYY-MM-DD". */
export function calendarDayOfMonth(day: string): number {
  return Number(day.slice(8, 10));
}

/** Formats a calendar date (not an instant), e.g. for column headings. */
export function formatCalendarDate(day: string, options: Intl.DateTimeFormatOptions): string {
  // Noon UTC is the same calendar date everywhere in the Americas.
  return new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", ...options }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

// ---- Eastern wall-clock time → instant ------------------------------------------

// How far the business time zone is ahead of UTC at an instant, in ms
// (negative for Eastern: -5h in winter, -4h in summer).
function zoneOffsetMs(instant: number): number {
  const parts = Object.fromEntries(
    formatter({
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, Number(p.value)]),
  );
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The instant at which it's `day` `time` in Eastern time. */
export function businessTimeToDate(day: string, time = "00:00"): Date {
  const [y, mo, d] = day.split("-").map(Number);
  const [h, mi, s = 0] = time.split(":").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  // First guess with the offset at that wall time, then correct once in
  // case the guess landed on the other side of a daylight-saving change.
  let instant = wall - zoneOffsetMs(wall);
  instant = wall - zoneOffsetMs(instant);
  return new Date(instant);
}

/** Start of an Eastern calendar day, as an instant. */
export function startOfBusinessDay(day: string): Date {
  return businessTimeToDate(day, "00:00");
}

/**
 * Parses what a date or datetime-local input sends ("2026-12-09" or
 * "2026-12-09T14:30") as Eastern time. Returns null if empty or invalid.
 */
export function parseBusinessDateTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = DATE_TIME_RE.exec(value.trim());
  if (!m || !isDateString(`${m[1]}-${m[2]}-${m[3]}`)) return null;
  const time = m[4] ? `${m[4]}:${m[5]}:${m[6] ?? "00"}` : "00:00";
  return businessTimeToDate(`${m[1]}-${m[2]}-${m[3]}`, time);
}

/** An instant as a datetime-local input value in Eastern time ("2026-12-09T14:30"). */
export function toBusinessDateTimeInput(date: Date): string {
  const parts = Object.fromEntries(
    formatter({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${businessDateString(date)}T${parts.hour}:${parts.minute}`;
}
