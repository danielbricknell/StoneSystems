// What happens to a row on the Testing page after each comparison. Pure.

import type { Difference } from "./compare";

export type FindingStatus = "new" | "looking" | "explained" | "waiting" | "fixed";
export type Finding = {
  status: string;
  theirs: string | null;
  ours: string | null;
  explainedTheirs: string | null;
  explainedOurs: string | null;
};
export type FindingChange = {
  status: FindingStatus;
  theirs: string | null;
  ours: string | null;
  explainedTheirs: string | null;
  explainedOurs: string | null;
  note?: string;
};

/**
 * The row as it should be now, or null to leave it alone. `complete` is
 * whether everything was read: only then is a missing difference really gone.
 */
export function nextFinding(existing: Finding | null, difference: Difference | null, complete: boolean): FindingChange | null {
  if (!difference) {
    if (!existing || !complete || existing.status === "fixed") return null;
    return { ...pick(existing), status: "fixed", note: "No longer different." };
  }
  const { theirs, ours, cause, gap, waiting } = difference;
  const explained = { theirs, ours, explainedTheirs: theirs, explainedOurs: ours };
  if (!existing) {
    return cause
      ? { ...explained, status: "explained", note: cause }
      : { status: waiting ? "waiting" : "new", theirs, ours, explainedTheirs: null, explainedOurs: null, note: waiting ?? gap };
  }
  const same = existing.theirs === theirs && existing.ours === ours;
  const kept = existing.explainedTheirs === theirs && existing.explainedOurs === ours;
  if (existing.status === "explained" && kept) return null;
  if (cause) return { ...explained, status: "explained", note: cause };
  if (waiting && ["new", "fixed", "explained"].includes(existing.status)) return { ...pick(existing), theirs, ours, status: "waiting", note: waiting };
  if (existing.status === "explained") {
    return { ...pick(existing), theirs, ours, status: "new", note: "The numbers changed since this was explained." };
  }
  if (existing.status === "fixed") return { ...pick(existing), theirs, ours, status: "new", note: "Different again." };
  return same ? null : { ...pick(existing), theirs, ours, status: existing.status as FindingStatus };
}

const pick = (f: Finding) => ({
  theirs: f.theirs,
  ours: f.ours,
  explainedTheirs: f.explainedTheirs,
  explainedOurs: f.explainedOurs,
});
