// The names used on the Testing page.

export const STATUSES = [
  { value: "new", label: "New", tone: "badge badge-danger" },
  { value: "looking", label: "Looking into it", tone: "badge badge-warning" },
  { value: "waiting", label: "Waiting", tone: "badge badge-info" },
  { value: "explained", label: "Explained", tone: "badge" },
  { value: "fixed", label: "Fixed", tone: "badge badge-success" },
] as const;

export const statusOf = (value: string) => STATUSES.find((s) => s.value === value) ?? STATUSES[0];

/** Still needs someone. */
export const OPEN_STATUSES: readonly string[] = ["new", "looking", "waiting"];

export const KINDS = [
  { value: "request", label: "Requests" },
  { value: "quote", label: "Quotes" },
  { value: "job", label: "Jobs" },
  { value: "visit", label: "Visits" },
  { value: "invoice", label: "Invoices" },
  { value: "time", label: "Hours" },
  { value: "quickbooks", label: "QuickBooks" },
  { value: "other", label: "Other records" },
  { value: "error", label: "Errors" },
  { value: "report", label: "Reported problems" },
] as const;

export const kindGroup = (kind: string) => (KINDS.some((k) => k.value === kind) ? kind : "other");
