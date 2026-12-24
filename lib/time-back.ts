// Editing a time entry can start from several pages. `back` in the address
// says which one to return to; anything but these pages is ignored.
const ID = "[0-9a-f-]{36}";
const ALLOWED = new RegExp(`^/(time|jobs/${ID}|visits\\?open=${ID})$`);

export function readBack(value: unknown): string | null {
  return typeof value === "string" && ALLOWED.test(value) ? value : null;
}

export function editStartHref(entryId: string, back: string): string {
  return `/time/${entryId}?${new URLSearchParams({ back })}`;
}
