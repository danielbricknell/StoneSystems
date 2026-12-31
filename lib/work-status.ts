// The statuses Jobber shows on its lists, worked out from what's stored.
// Nothing here is saved: a job is "Late" because of its visits, not because
// someone set it to late.

import { addCalendarDays, businessDateString, startOfBusinessDay } from "./time";
import { hasDate } from "./visits";

type VisitLike = { startTime: Date | null; endTime: Date | null; status: string }; // no times: no date yet
type JobLike = {
  type: string;
  status: string;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  appointments: VisitLike[];
  invoiceReminders?: { dueOn: string }[]; // those still open (OPEN_REMINDERS)
};

// In the order Jobber lists them.
export const JOB_LIST_STATUSES = [
  { value: "late", label: "Late" },
  { value: "requires_invoicing", label: "Requires invoicing" },
  { value: "action_required", label: "Action required" },
  { value: "unscheduled", label: "Unscheduled" },
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "ongoing", label: "Active" }, // a recurring job that has started, without visits
  { value: "archived", label: "Archived" },
] as const;

export type JobListStatus = (typeof JOB_LIST_STATUSES)[number]["value"];

export const JOB_STATUS_TONES: Record<JobListStatus, string> = {
  late: "badge badge-danger",
  requires_invoicing: "badge badge-warning",
  action_required: "badge badge-warning",
  unscheduled: "badge badge-warning",
  today: "badge badge-success",
  upcoming: "badge badge-info",
  ongoing: "badge badge-success",
  archived: "badge",
};

export function jobStatusLabel(status: JobListStatus): string {
  return JOB_LIST_STATUSES.find((s) => s.value === status)!.label;
}

/** A visit that still has to happen. */
export function visitIsOpen(visit: { status: string }): boolean {
  return visit.status !== "done";
}

export const visitStatusLabel = (status: string): string => (status === "done" ? "Completed" : "Scheduled");

/** As in Jobber an open visit is late once its end has passed. */
export function visitIsLate(visit: VisitLike, now = new Date()): boolean {
  return visitIsOpen(visit) && visit.endTime !== null && visit.endTime < now;
}

/** An open visit that still has to be given a date. */
export function visitIsUnscheduled(visit: VisitLike): boolean {
  return visitIsOpen(visit) && !hasDate(visit);
}

export function jobListStatus(job: JobLike, now = new Date()): JobListStatus {
  if (job.status === "invoiced" || job.status === "closed") return "archived";
  if (job.status === "completed") return "requires_invoicing";

  const today = businessDateString(now);
  // A recurring job with an invoice reminder that's due.
  if (job.invoiceReminders?.some((reminder) => reminder.dueOn <= today)) return "requires_invoicing";
  const tomorrow = startOfBusinessDay(addCalendarDays(today, 1));
  if (job.appointments.length === 0) {
    if (!job.scheduledStart) return "unscheduled";
    // Given dates but no visits. With no visit to miss it's never late: once
    // those dates have passed there's a next step to choose, as in Jobber. A
    // recurring one ("As needed") is active from the day after it starts.
    if ((job.scheduledEnd ?? job.scheduledStart) < startOfBusinessDay(today)) return "action_required";
    if (job.type === "recurring" && job.scheduledStart < startOfBusinessDay(today)) return "ongoing";
    return job.scheduledStart < tomorrow ? "today" : "upcoming";
  }

  // The job itself is only late from the next day; until then it's still today's.
  if (job.appointments.some((v) => visitIsLate(v, startOfBusinessDay(today)))) return "late";
  const open = job.appointments.filter(visitIsOpen);
  // Every visit is done but the job is still open: complete it or book more.
  if (open.length === 0) return "action_required";
  const dated = open.filter(hasDate);
  if (dated.length === 0) return "unscheduled"; // only visits still to be given a date
  return dated.some((v) => v.startTime < tomorrow) ? "today" : "upcoming";
}

/** Jobber's "Ending within 30 days": a recurring job that's about to run out. */
export function jobEndsSoon(job: { type: string; status: string; scheduledEnd: Date | null }, now = new Date()): boolean {
  if (job.type !== "recurring" || !job.scheduledEnd || job.status === "invoiced" || job.status === "closed") return false;
  const today = businessDateString(now);
  return job.scheduledEnd >= startOfBusinessDay(today) && job.scheduledEnd < startOfBusinessDay(addCalendarDays(today, 31));
}

export const JOB_TYPES = [
  { value: "one_off", label: "One-off" },
  { value: "recurring", label: "Recurring" },
] as const;

export const jobTypeLabel = (type: string): string => (type === "recurring" ? "Recurring job" : "One-off job");

/** The date to show in the list: the next open visit, else the last one. */
export function jobListDate(job: JobLike): Date | null {
  const dated = job.appointments.filter(hasDate);
  const open = dated.filter(visitIsOpen).map((v) => v.startTime.getTime());
  if (open.length > 0) return new Date(Math.min(...open));
  const all = dated.map((v) => v.startTime.getTime());
  return all.length > 0 ? new Date(Math.max(...all)) : job.scheduledStart;
}

// ---- Requests ---------------------------------------------------------------

// In the order Jobber lists them (it also has "Needs approval", for online bookings).
export const REQUEST_LIST_STATUSES = [
  { value: "new", label: "New", badge: "badge badge-warning" },
  { value: "assessment_completed", label: "Assessment complete", badge: "badge badge-warning" },
  { value: "overdue", label: "Overdue", badge: "badge badge-danger" },
  { value: "unscheduled", label: "Unscheduled", badge: "badge badge-warning" },
  { value: "today", label: "Today", badge: "badge badge-success" },
  { value: "upcoming", label: "Upcoming", badge: "badge badge-info" },
  { value: "converted", label: "Converted", badge: "badge badge-success" },
  { value: "archived", label: "Archived", badge: "badge" },
] as const;

export type RequestListStatus = (typeof REQUEST_LIST_STATUSES)[number]["value"];

export const requestStatusOf = (status: RequestListStatus) => REQUEST_LIST_STATUSES.find((s) => s.value === status)!;

type AssessmentLike = { startTime: Date | null; endTime: Date | null; completedAt: Date | null };

/** An assessment has the time it was completed where a visit has a status. */
export const assessmentStatus = (assessment: { completedAt: Date | null }) => (assessment.completedAt ? "done" : "scheduled");

/** Where a request stands, which follows from its assessment until it's converted or archived. */
export function requestListStatus(request: { status: string; assessment: AssessmentLike | null }, now = new Date()): RequestListStatus {
  if (request.status === "converted" || request.status === "archived") return request.status;
  const { assessment } = request;
  if (!assessment) return "new";
  if (assessment.completedAt) return "assessment_completed";
  if (!hasDate(assessment)) return "unscheduled";
  // As for a job: late from the next day.
  const today = businessDateString(now);
  if (assessment.endTime < startOfBusinessDay(today)) return "overdue";
  return assessment.startTime < startOfBusinessDay(addCalendarDays(today, 1)) ? "today" : "upcoming";
}

// ---- Quotes -----------------------------------------------------------------

// Jobber's names for the stored quote statuses.
export const QUOTE_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Awaiting response",
  changes_requested: "Changes requested",
  accepted: "Approved",
  converted: "Converted",
  expired: "Archived",
};

export function quoteStatusLabel(status: string): string {
  return QUOTE_STATUS_LABELS[status] ?? status;
}

// ---- Customers --------------------------------------------------------------

export const CUSTOMER_STATUSES = {
  lead: { label: "Lead", badge: "badge badge-info" },
  active: { label: "Active", badge: "badge badge-success" },
  archived: { label: "Archived", badge: "badge" },
} as const;

/** As in Jobber, a lead becomes an active customer with their first job. */
export function customerStatus(customer: { archivedAt: Date | null }, jobCount: number): keyof typeof CUSTOMER_STATUSES {
  if (customer.archivedAt) return "archived";
  return jobCount > 0 ? "active" : "lead";
}

// ---- Invoices ---------------------------------------------------------------

const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Awaiting payment",
  paid: "Paid",
  overdue: "Past due",
  bad_debt: "Bad debt",
  void: "Voided",
};

export function invoiceStatusLabel(status: string): string {
  return INVOICE_STATUS_LABELS[status] ?? status;
}
