import { parseBusinessDateTime } from "./time";

export function str(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// Date and datetime-local inputs are typed in Eastern time (see lib/time.ts),
// whatever time zone the server runs in.
export function dateOrNull(formData: FormData, key: string): Date | null {
  return parseBusinessDateTime(str(formData, key));
}

export function numberOrNull(formData: FormData, key: string): number | null {
  const value = str(formData, key);
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export const isId = (value: string | null): value is string => !!value && /^[0-9a-f-]{36}$/i.test(value);
