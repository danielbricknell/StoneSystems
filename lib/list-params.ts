// Helpers for list pages (Customers, Requests, Quotes, Jobs, Invoices): the
// filters, search and sorting live in the address, as in Jobber, so a
// filtered list can be bookmarked and linked to from Home.

export type SearchParams = Record<string, string | string[] | undefined>;

/** One value from the address, trimmed ("" when missing). */
export function param(params: SearchParams, key: string): string {
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** The same list with some values changed ("" or null removes one). */
export function listHref(
  path: string,
  params: SearchParams,
  changes: Record<string, string | number | null> = {},
): string {
  const next = new URLSearchParams();
  for (const key of Object.keys(params)) {
    const value = param(params, key);
    if (value) next.set(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === "") next.delete(key);
    else next.set(key, String(value));
  }
  const query = next.toString();
  return query ? `${path}?${query}` : path;
}

export type SortDirection = "asc" | "desc";

export function sortFrom(
  params: SearchParams,
  keys: readonly string[],
  fallback: { key: string; dir: SortDirection },
): { key: string; dir: SortDirection } {
  const key = param(params, "sort");
  if (!keys.includes(key)) return fallback;
  return { key, dir: param(params, "dir") === "desc" ? "desc" : "asc" };
}

type Sortable = string | number | Date | null | undefined;

/** Sorts a copy; missing values always go last. */
export function sortRows<T>(rows: T[], value: (row: T) => Sortable, dir: SortDirection): T[] {
  const sign = dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || x === undefined || x === "") return y === null || y === undefined || y === "" ? 0 : 1;
    if (y === null || y === undefined || y === "") return -1;
    if (typeof x === "string" && typeof y === "string") {
      return sign * x.localeCompare(y, "en-US", { sensitivity: "base", numeric: true });
    }
    return sign * (Number(x) - Number(y));
  });
}

/** True when every word of `q` appears somewhere in `fields`. */
export function matchesSearch(q: string, fields: (string | null | undefined)[]): boolean {
  if (!q) return true;
  const text = fields.filter(Boolean).join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

// Long lists show this many rows, with a "Show more" link for the rest.
export const PAGE_SIZE = 100;

export function rowsToShow(params: SearchParams): number {
  const n = Number(param(params, "show"));
  return Number.isInteger(n) && n > PAGE_SIZE ? n : PAGE_SIZE;
}
