// Editing a time entry can start from several pages. `back` in the address
// says which one to return to (with its person and dates, for Approve time); anything but these pages is ignored.
const ID = "[0-9a-f-]{36}";
const DAY = "\\d{4}-\\d{2}-\\d{2}";
const ALLOWED = new RegExp(
  `^/(time|jobs/${ID}|service-requests/${ID}|visits\\?open=${ID}|time/by-person\\?person=${ID}&from=${DAY}&to=${DAY})$`,
);

export function readBack(value: unknown): string | null {
  return typeof value === "string" && ALLOWED.test(value) ? value : null;
}

export function editStartHref(entryId: string, back: string): string {
  return `/time/${entryId}?${new URLSearchParams({ back })}`;
}
