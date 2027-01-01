import assert from "node:assert/strict";
import { test } from "node:test";
import { formatHoursMinutes, regularMinutes, unpaidMinutes } from "./hours";

const at = (time: string) => new Date(`2026-12-18T${time}Z`);
const entry = (start: string, end: string | null, category: string | null = null, breakMinutes: number | null = null) => ({
  clockIn: at(start), clockOut: end ? at(end) : null, category, breakMinutes,
});

test("a break isn't counted as hours worked", () => {
  const day = [entry("12:49:00", "15:15:00"), entry("15:15:00", "16:57:00"), entry("16:58:00", "18:22:00", "Break"), entry("18:22:00", "21:38:00", "General")];
  assert.equal(formatHoursMinutes(regularMinutes(day)), "7h 24m");
  assert.equal(formatHoursMinutes(unpaidMinutes(day)), "1h 24m");
});

test("a break taken off an entry is unpaid too; a running timer counts for nothing yet", () => {
  const day = [entry("12:00:00", "16:00:00", null, 30), entry("16:00:00", null, "Break"), entry("16:00:00", null, null, 15)];
  assert.deepEqual([regularMinutes(day), unpaidMinutes(day)], [210, 30]);
});

test("added up to the second, then rounded once", () => {
  assert.equal(regularMinutes([entry("12:00:00", "12:10:35"), entry("13:00:00", "13:10:35")]), 21, "not 11 + 11");
});
