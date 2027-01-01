// What a need can be and how they're ordered (Employee Hub). No database
// here, so the browser and the tests can use it.

export const NEED_STATUSES = ["requested", "ordered", "ready", "done", "declined"] as const;
export type Status = (typeof NEED_STATUSES)[number];
export const OPEN_STATUSES = ["requested", "ordered", "ready"] as const satisfies readonly Status[];

export const STATUS_LABELS: Record<Status, string> = {
  requested: "Requested",
  ordered: "Ordered",
  ready: "Ready to pick up",
  done: "Done",
  declined: "Declined",
};
export const STATUS_BADGES: Record<Status, string> = {
  requested: "badge badge-info",
  ordered: "badge badge-warning",
  ready: "badge badge-success",
  done: "badge",
  declined: "badge badge-danger",
};

export const NEED_URGENCIES = ["whenever", "week", "urgent"] as const;
export type Urgency = (typeof NEED_URGENCIES)[number];
export const URGENCY_LABELS: Record<Urgency, string> = { whenever: "Whenever", week: "This week", urgent: "Urgent" };

export const isStatus = (value: unknown): value is Status => NEED_STATUSES.includes(value as Status);
export const isUrgency = (value: unknown): value is Urgency => NEED_URGENCIES.includes(value as Urgency);
export const isOpen = (status: Status): boolean => (OPEN_STATUSES as readonly Status[]).includes(status);

/** A request as it reads in an email. */
export function requestLines(need: {
  what: string;
  quantity: number | null;
  type: string | null;
  restock: boolean;
  depot: { name: string } | null;
  notes: string | null;
}): string {
  const about = [need.quantity && `Quantity: ${need.quantity}`, need.restock ? "Truck restock" : need.type, need.depot?.name];
  return [need.what, about.filter(Boolean).join(" · "), need.notes].filter(Boolean).join("\n");
}

/** Open ones first, the most urgent at the top, then the newest. */
export function sortNeeds<T extends { status: Status; urgency: Urgency; createdAt: Date }>(needs: T[]): T[] {
  const rank = (need: T) => (isOpen(need.status) ? NEED_URGENCIES.indexOf(need.urgency) + 1 : 0);
  return [...needs].sort((a, b) => rank(b) - rank(a) || b.createdAt.getTime() - a.createdAt.getTime());
}
