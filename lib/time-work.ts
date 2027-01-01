// What a time entry is for: a job, a request's assessment, or a category such as driving.

// Time that isn't for anything in particular, as in Jobber. Always available
// (it isn't one of the categories in Settings), because timers fall back to it.
export const GENERAL = "General";

// Breaks tracked as time, as Jobber names them. They aren't counted as hours worked.
export const BREAK = "Break";
export const isBreak = (entry: { category: string | null }): boolean => entry.category?.toLowerCase() === BREAK.toLowerCase();

/** What time is for: a job, a request (its assessment) or a category. Always one of the three. */
export type Work = { jobId: string | null; requestId: string | null; category: string | null };

export function isGeneral(entry: Work): boolean {
  return entry.jobId === null && entry.requestId === null && entry.category === GENERAL;
}

/** General first, then the categories from Settings. */
export function withGeneral(categories: string[]): string[] {
  return [GENERAL, ...categories.filter((c) => c.toLowerCase() !== GENERAL.toLowerCase())];
}

/** What an entry has to be loaded with for its title. */
export const WITH_WORK = {
  job: { select: { title: true } },
  request: { select: { title: true, customerName: true } },
} as const;

type RequestLike = { title: string | null; customerName: string | null };
type WorkLike = { job: { title: string } | null; request: RequestLike | null; category: string | null };

export function requestTitle(request: RequestLike): string {
  return request.title ?? `Request from ${request.customerName ?? "someone"}`;
}

export function workTitle(entry: WorkLike): string {
  if (entry.job) return entry.job.title;
  if (entry.request) return requestTitle(entry.request);
  return entry.category ?? "No job";
}

/** The page of the job or request; null for time under a category. */
export function workHref(entry: { jobId: string | null; requestId: string | null }): string | null {
  if (entry.jobId) return `/jobs/${entry.jobId}`;
  return entry.requestId ? `/service-requests/${entry.requestId}` : null;
}

/** The value of the "Job or category" box for an entry. */
export function workValue(entry: Work): string {
  if (entry.jobId) return `job:${entry.jobId}`;
  if (entry.requestId) return `request:${entry.requestId}`;
  return entry.category ? `category:${entry.category}` : "";
}

export const onJob = (jobId: string): Work => ({ jobId, requestId: null, category: null });
export const onRequest = (requestId: string): Work => ({ jobId: null, requestId, category: null });
export const underCategory = (category: string): Work => ({ jobId: null, requestId: null, category });

/** Reads the box; null when nothing (or nonsense) was chosen. */
export function parseWork(value: string | null): Work | null {
  const [, kind, chosen] = /^(job|request|category):(.+)$/.exec(value ?? "") ?? [];
  if (!kind || !chosen) return null;
  return kind === "job" ? onJob(chosen) : kind === "request" ? onRequest(chosen) : underCategory(chosen);
}

/** How an entry's approval is shown, the same everywhere. */
export const APPROVAL_LABELS = { pending: "To approve", approved: "Approved", rejected: "Rejected" };
