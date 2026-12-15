// What a time entry is for: a job, or a category such as driving.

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
