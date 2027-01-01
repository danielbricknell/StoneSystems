// How tools are numbered and who may sign them out (Employee Hub). No
// database here, so the browser and the tests can use it.

/** "7" is kept as "007": the digits at the end are padded to three. */
export function tidyNumber(text: string): string {
  return text.trim().replace(/\d+$/, (digits) => digits.padStart(3, "0"));
}

export function sameNumber(a: string, b: string): boolean {
  return tidyNumber(a).toLowerCase() === tidyNumber(b).toLowerCase();
}

/**
 * One more than the highest so far. Longer runs of digits are serial numbers,
 * so they don't count. The prefix may itself end in a digit ("C1").
 */
export function nextNumber(numbers: string[], prefix = ""): string {
  const used = numbers
    .map((number) => (number.toLowerCase().startsWith(prefix.toLowerCase()) ? number.slice(prefix.length) : number))
    .map((number) => /\d+$/.exec(number)?.[0] ?? "").filter((digits) => digits && digits.length <= 6);
  return prefix + String(Math.max(0, ...used.map(Number)) + 1).padStart(3, "0");
}

/** "Jane Smith" → "JS". What a truck's prefix starts out as. */
export function initialsOf(name: string): string {
  return name
    .split(/[\s.-]+/)
    .filter((word) => /^\p{L}/u.test(word))
    .slice(0, 3)
    .map((word) => word[0]!.toUpperCase())
    .join("");
}

export const MAX_PREFIX_LENGTH = 5;

export function readPrefix(text: string | null): string | null | "invalid" {
  const typed = text?.trim().toUpperCase() ?? "";
  if (!typed) return null;
  return typed.length <= MAX_PREFIX_LENGTH && /^[\p{L}\d-]+$/u.test(typed) ? typed : "invalid";
}

/** What's on the tool's label: the truck's prefix, then the number. */
export function toolLabel(number: string, prefix: string | null): string {
  return prefix ? `${prefix}-${number}` : number;
}

/** Why a company tool can't go from `holderId` to `to` (null: back in). */
export function holdProblem(move: {
  holderId: string | null;
  to: string | null;
  by: string;
  manages: boolean;
}): "taken" | "not-yours" | null {
  if (move.manages) return null;
  if (move.to === null) return move.holderId === move.by ? null : "not-yours";
  if (move.to !== move.by) return "not-yours";
  return move.holderId === null || move.holderId === move.by ? null : "taken";
}
