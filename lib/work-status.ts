// The statuses Jobber shows on its lists, worked out from what's stored.
// Nothing here is saved: a job is "Late" because of its visits, not because
// someone set it to late.

import { addCalendarDays, businessDateString, startOfBusinessDay } from "./time";

type VisitLike = { startTime: Date; endTime: Date; status: string };
type JobLike = {
  status: string;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  appointments: VisitLike[];
};

// In the order Jobber lists them.
export const JOB_LIST_STATUSES = [
  { value: "late", label: "Late" },
  { value: "requires_invoicing", label: "Requires invoicing" },
  { value: "action_required", label: "Action required" },
  { value: "unscheduled", label: "Unscheduled" },
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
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
  archived: "badge",
};

export function jobStatusLabel(status: JobListStatus): string {
  return JOB_LIST_STATUSES.find((s) => s.value === status)!.label;
}

/** A visit that still has to happen (not completed, and not a no-show). */
export function visitIsOpen(visit: { status: string }): boolean {
  return visit.status !== "done" && visit.status !== "no_show";
}

/** An open visit from an earlier day, as Jobber marks it "Overdue". */
export function visitIsLate(visit: VisitLike, now = new Date()): boolean {
  return visitIsOpen(visit) && visit.endTime < startOfBusinessDay(businessDateString(now));
}

export function jobListStatus(job: JobLike, now = new Date()): JobListStatus {
  if (job.status === "invoiced" || job.status === "closed") return "archived";
  if (job.status === "completed") return "requires_invoicing";

  // A job given dates but no visits yet counts as one visit on those dates.
  const visits: VisitLike[] =
    job.appointments.length > 0
      ? job.appointments
      : job.scheduledStart
        ? [{ startTime: job.scheduledStart, endTime: job.scheduledEnd ?? job.scheduledStart, status: "scheduled" }]
        : [];
  if (visits.length === 0) return "unscheduled";

  if (visits.some((v) => visitIsLate(v, now))) return "late";
  const open = visits.filter(visitIsOpen);
  // Every visit is done but the job is still open: complete it or book more.
  if (open.length === 0) return "action_required";
  const tomorrow = startOfBusinessDay(addCalendarDays(businessDateString(now), 1));
  return open.some((v) => v.startTime < tomorrow) ? "today" : "upcoming";
}

/** The date to show in the list: the next open visit, else the last one. */
export function jobListDate(job: JobLike): Date | null {
  const open = job.appointments.filter(visitIsOpen).map((v) => v.startTime.getTime());
  if (open.length > 0) return new Date(Math.min(...open));
  const all = job.appointments.map((v) => v.startTime.getTime());
  return all.length > 0 ? new Date(Math.max(...all)) : job.scheduledStart;
}

// ---- Quotes -----------------------------------------------------------------

// Jobber's names for the stored quote statuses.
export const QUOTE_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Awaiting response",
  accepted: "Approved",
  declined: "Declined",
  expired: "Archived",
  converted: "Converted",
};

export function quoteStatusLabel(status: string): string {
  return QUOTE_STATUS_LABELS[status] ?? status;
}

// ---- Customers --------------------------------------------------------------

/** As in Jobber, a lead becomes an active customer with their first job. */
export function customerStatus(jobCount: number): "lead" | "active" {
  return jobCount > 0 ? "active" : "lead";
}

// ---- Invoices ---------------------------------------------------------------

const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Awaiting payment",
  paid: "Paid",
  overdue: "Past due",
  void: "Void",
};

export function invoiceStatusLabel(status: string): string {
  return INVOICE_STATUS_LABELS[status] ?? status;
}
