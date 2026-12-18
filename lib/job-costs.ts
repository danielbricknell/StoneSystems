// What a job cost: materials (unit cost of its lines), labor and expenses.

import { workedMinutes } from "./pay-periods";
import { toNumber } from "./totals";

type Num = number | { toNumber(): number } | null;
type Entry = {
  clockIn: Date;
  clockOut: Date | null;
  breakMinutes: number | null;
  laborRate: Num;
  user: { laborCostPerHour: Num };
};

const round = (n: number) => Math.round(n * 100) / 100;

/** The rate saved with the entry, or the person's current one for older entries; null if neither is set. */
export function laborCost(entry: Entry): number | null {
  const rate = entry.laborRate ?? entry.user.laborCostPerHour;
  return rate === null ? null : round((workedMinutes(entry) / 60) * toNumber(rate));
}

export function lineItemsCost(lines: { quantity: Num; unitCost: Num }[]): number {
  return round(lines.reduce((sum, line) => sum + toNumber(line.quantity) * toNumber(line.unitCost), 0));
}
