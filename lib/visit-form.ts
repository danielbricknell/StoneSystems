// Reading the form fields of VisitTimeFields and TeamPicker, for a job's visit
// and a request's assessment. Server-side.

import { str } from "./form-data";
import { readVisitSchedule } from "./recurrence";
import { NO_DATE, readVisitTimes } from "./visits";

export function userIdsFrom(formData: FormData): string[] {
  const ids = formData.getAll("userIds").filter((v): v is string => typeof v === "string");
  return Array.from(new Set(ids));
}

export function visitTimesFrom(formData: FormData) {
  if (formData.get("later") !== null) return NO_DATE;
  return readVisitTimes(str(formData, "startTime"), str(formData, "endTime"), formData.get("anytime") !== null);
}

export function teamFrom(formData: FormData) {
  return { create: userIdsFrom(formData).map((userId) => ({ userId })) };
}

/** The schedule of a recurring job, from RecurringFields; a string says what's wrong with it. */
export function visitScheduleFrom(formData: FormData) {
  try {
    return readVisitSchedule(JSON.parse(str(formData, "schedule") ?? "null"));
  } catch {
    return "missing";
  }
}
