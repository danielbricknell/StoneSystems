// Visits: when they are and who's on them. As in Jobber a visit has one time
// and any number of people, possibly nobody yet ("Unassigned"), and may have
// no set time ("Anytime": it covers whole Eastern days), or no date yet
// ("Unscheduled").

import {
  addCalendarDays,
  businessDateString,
  businessTimeToDate,
  formatDate,
  formatDateTime,
  formatTime,
  isDateString,
  parseBusinessDateTime,
  startOfBusinessDay,
  toBusinessDateTimeInput,
} from "./time";

export type VisitTimes = { startTime: Date; endTime: Date; allDay: boolean };
/** Also a visit that has no date yet. */
export type AnyVisitTimes = { startTime: Date | null; endTime: Date | null; allDay: boolean };

export const NO_DATE = { startTime: null, endTime: null, allDay: false } as const;

export function hasDate<V extends { startTime: Date | null; endTime: Date | null }>(
  visit: V,
): visit is V & { startTime: Date; endTime: Date } {
  return visit.startTime !== null && visit.endTime !== null;
}
type Member = { user: { fullName: string } };

/** What to load to show who's on a visit, by name. */
export const WITH_TEAM = {
  team: {
    orderBy: { user: { fullName: "asc" as const } },
    include: { user: { select: { id: true, fullName: true } } },
  },
};

/** The last second of an Eastern day. */
function endOfBusinessDay(day: string): Date {
  return new Date(startOfBusinessDay(addCalendarDays(day, 1)).getTime() - 1000);
}

/** The times from a visit form. "Anytime" may leave the end out: one day. */
export function readVisitTimes(start: string | null, end: string | null, anytime: boolean): VisitTimes | "missing" | "times" {
  if (anytime) {
    const first = start?.slice(0, 10);
    const last = end?.slice(0, 10) || first;
    if (!isDateString(first) || !isDateString(last)) return "missing";
    if (last < first) return "times";
    return { startTime: startOfBusinessDay(first), endTime: endOfBusinessDay(last), allDay: true };
  }
  const startTime = parseBusinessDateTime(start);
  const endTime = parseBusinessDateTime(end);
  if (!startTime || !endTime) return "missing";
  return endTime <= startTime ? "times" : { startTime, endTime, allDay: false };
}

/**
 * A visit moved by whole days and, if `clock` ("HH:MM") is given, to another
 * time of day. It keeps its length. An Anytime visit stays Anytime.
 */
export function shiftVisit(visit: VisitTimes, days: number, clock?: string): VisitTimes {
  const day = addCalendarDays(businessDateString(visit.startTime), days);
  if (visit.allDay) {
    const last = addCalendarDays(businessDateString(visit.endTime), days);
    return { startTime: startOfBusinessDay(day), endTime: endOfBusinessDay(last), allDay: true };
  }
  const startTime = businessTimeToDate(day, clock ?? toBusinessDateTimeInput(visit.startTime).slice(11));
  const length = visit.endTime.getTime() - visit.startTime.getTime();
  return { startTime, endTime: new Date(startTime.getTime() + length), allDay: false };
}

function oneDay(visit: VisitTimes): boolean {
  return businessDateString(visit.startTime) === businessDateString(visit.endTime);
}

/** "Dec 30, 2026, 9:00 AM – 5:00 PM", "Dec 30, 2026, Anytime" or "Unscheduled" */
export function visitWhen(visit: AnyVisitTimes): string {
  if (!hasDate(visit)) return "Unscheduled";
  if (visit.allDay) {
    const last = oneDay(visit) ? "" : ` – ${formatDate(visit.endTime)}`;
    return `${formatDate(visit.startTime)}${last}, Anytime`;
  }
  return `${formatDateTime(visit.startTime)} – ${oneDay(visit) ? formatTime(visit.endTime) : formatDateTime(visit.endTime)}`;
}

/** "Dec 30, 2026, 9:00 AM", "Dec 30, 2026, Anytime" or "To be scheduled" */
export function visitStart(visit: AnyVisitTimes): string {
  if (!hasDate(visit)) return "To be scheduled";
  return visit.allDay ? `${formatDate(visit.startTime)}, Anytime` : formatDateTime(visit.startTime);
}

/** A visit's date, and its time to show underneath (none when unscheduled). */
export type VisitLines = { date: string; time?: string };

/** visitWhen on two lines: "Dec 30, 2026" and "9:00 AM – 5:00 PM" */
export function visitWhenLines(visit: AnyVisitTimes): VisitLines {
  if (!hasDate(visit)) return { date: "Unscheduled" };
  const last = oneDay(visit) ? "" : ` – ${formatDate(visit.endTime)}`;
  return { date: `${formatDate(visit.startTime)}${last}`, time: visitHours(visit) };
}

/** visitStart on two lines: "Dec 30, 2026" and "9:00 AM" */
export function visitStartLines(visit: AnyVisitTimes): VisitLines {
  if (!hasDate(visit)) return { date: "To be scheduled" };
  return { date: formatDate(visit.startTime), time: visit.allDay ? "Anytime" : formatTime(visit.startTime) };
}

export function visitEnd(visit: VisitTimes): string {
  return visit.allDay ? `${formatDate(visit.endTime)}, Anytime` : formatDateTime(visit.endTime);
}

/** Just the hours: "9:00 AM – 5:00 PM" or "Anytime" */
export function visitHours(visit: VisitTimes): string {
  return visit.allDay ? "Anytime" : `${formatTime(visit.startTime)} – ${formatTime(visit.endTime)}`;
}

export function teamNames(team: Member[]): string {
  return team.length > 0 ? team.map((member) => member.user.fullName).join(", ") : "Unassigned";
}

/** What a new visit's times start out as, from Settings → Schedule. */
export function usualHours(settings: { visitStart: string; visitMinutes: number }): { start: string; end: string } {
  const [h, m] = settings.visitStart.split(":").map(Number);
  const end = Math.min(h! * 60 + m! + settings.visitMinutes, 24 * 60 - 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { start: settings.visitStart, end: `${pad(Math.floor(end / 60))}:${pad(end % 60)}` };
}
