// When an invoice is due, with Jobber's choices: a number of days after it's
// issued, or the end of a month. No database.

import { addCalendarDays, addCalendarMonths } from "./time";

/** One of the two is set, or neither: on a customer the default, on an invoice no due date. */
export type Terms = { termsDays: number | null; termsEnd: TermsEnd | null };
export type TermsEnd = "month" | "next_month";

export const NO_TERMS: Terms = { termsDays: null, termsEnd: null };
export const TERMS_LIMITS = { min: 0, max: 365 } as const;
export const TERMS_ENDS: { value: TermsEnd; label: string }[] = [
  { value: "month", label: "End of the month" },
  { value: "next_month", label: "End of next month" },
];
/** In the box: type a number of days yourself. */
export const OWN_TERMS = "own";

export const inDays = (termsDays: number): Terms => ({ termsDays, termsEnd: null });
const isDays = (n: number) => Number.isInteger(n) && n >= TERMS_LIMITS.min && n <= TERMS_LIMITS.max;
const wholeNumber = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value) : NaN);

export function termsLabel({ termsDays, termsEnd }: Terms): string {
  if (termsEnd) return TERMS_ENDS.find((end) => end.value === termsEnd)!.label;
  return termsDays === null ? "—" : termsDays === 0 ? "Due upon receipt" : `Net ${termsDays}`;
}

/** The value of the "Payment terms" box. */
export const termsValue = ({ termsDays, termsEnd }: Terms): string => termsEnd ?? (termsDays === null ? "" : String(termsDays));

export const sameTerms = (a: Terms, b: Terms): boolean => termsValue(a) === termsValue(b);

/** Reads the box (and the days typed beside it); null when it isn't right. */
export function readTerms(value: unknown, own?: unknown): Terms | null {
  if (value === "") return NO_TERMS;
  if (typeof value !== "string") return null;
  const end = TERMS_ENDS.find((option) => option.value === value);
  if (end) return { termsDays: null, termsEnd: end.value };
  const days = wholeNumber(value === OWN_TERMS && typeof own === "string" ? own : value);
  return isDays(days) ? inDays(days) : null;
}

export const termsFrom = (formData: FormData): Terms | null => readTerms(formData.get("terms"), formData.get("ownTerms"));

/** The days to choose from, from Settings: a list, or typed as "0, 7, 15". */
export function termsChoices(raw: unknown): number[] | null {
  const parts = typeof raw === "string" ? raw.split(/[\s,;]+/).filter(Boolean).map(wholeNumber) : raw;
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > 24 || !parts.every(isDays)) return null;
  return [...new Set<number>(parts)].sort((a, b) => a - b);
}

/** A customer's own terms, else the default. */
export const termsFor = (customer: Terms, standard: Terms): Terms => {
  const { termsDays, termsEnd } = termsValue(customer) === "" ? standard : customer;
  return { termsDays, termsEnd };
};

const lastOfMonth = (day: string, months: number) => addCalendarDays(addCalendarMonths(`${day.slice(0, 7)}-01`, months + 1), -1);

export function dueDateFor(issueDate: string | null, { termsDays, termsEnd }: Terms): string | null {
  if (!issueDate) return null;
  if (termsEnd) return lastOfMonth(issueDate, termsEnd === "month" ? 0 : 1);
  return termsDays === null ? null : addCalendarDays(issueDate, termsDays);
}
