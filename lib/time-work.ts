// What a time entry is for: a job, or a category such as driving.

// Time that isn't for anything in particular, as in Jobber. Always available
// (it isn't one of the categories in Settings), because timers fall back to it.
export const GENERAL = "General";

export function isGeneral(entry: { jobId: string | null; category: string | null }): boolean {
  return entry.jobId === null && entry.category === GENERAL;
}

/** General first, then the categories from Settings. */
export function withGeneral(categories: string[]): string[] {
  return [GENERAL, ...categories.filter((c) => c.toLowerCase() !== GENERAL.toLowerCase())];
}

type WorkLike = { job: { title: string } | null; category: string | null };

export function workTitle(entry: WorkLike): string {
  return entry.job?.title ?? entry.category ?? "No job";
}

/** The value of the "Job or category" box for an entry. */
export function workValue(entry: { jobId: string | null; category: string | null }): string {
  return entry.jobId ? `job:${entry.jobId}` : entry.category ? `category:${entry.category}` : "";
}

/** Reads the box; null when nothing (or nonsense) was chosen. */
export function parseWork(value: string | null): { jobId: string; category: null } | { jobId: null; category: string } | null {
  if (value?.startsWith("job:")) return { jobId: value.slice(4), category: null };
  if (value?.startsWith("category:") && value.length > 9) return { jobId: null, category: value.slice(9) };
  return null;
}

/** How an entry's approval is shown, the same everywhere. */
export const APPROVAL_LABELS = { pending: "To approve", approved: "Approved", rejected: "Rejected" };
