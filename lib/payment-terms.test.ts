import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_TERMS, dueDateFor, inDays, readTerms, termsChoices, termsFor, termsLabel, termsValue } from "./payment-terms";

const month = { termsDays: null, termsEnd: "month" as const };
const nextMonth = { termsDays: null, termsEnd: "next_month" as const };

test("the due date follows from the terms", () => {
  assert.equal(dueDateFor("2026-12-24", inDays(15)), "2027-01-08");
  assert.equal(dueDateFor("2026-12-24", inDays(0)), "2026-12-24");
  assert.equal(dueDateFor("2027-01-31", month), "2027-01-31");
  assert.equal(dueDateFor("2027-01-31", nextMonth), "2027-02-28");
  assert.equal(dueDateFor("2026-12-01", nextMonth), "2027-01-31");
  assert.equal(dueDateFor(null, inDays(15)), null);
  assert.equal(dueDateFor("2026-12-24", NO_TERMS), null);
});

test("terms go into the box and come back the same", () => {
  for (const terms of [inDays(0), inDays(50), month, nextMonth, NO_TERMS]) assert.deepEqual(readTerms(termsValue(terms)), terms);
  assert.deepEqual(readTerms("own", "21"), inDays(21));
  for (const [value, own] of [["own", ""], ["own", "1.5"], ["own", "366"], ["-1"], ["soon"], [null]]) assert.equal(readTerms(value, own), null);
  assert.deepEqual([inDays(0), inDays(30), month, nextMonth, NO_TERMS].map(termsLabel), ["Due upon receipt", "Net 30", "End of the month", "End of next month", "—"]);
});

test("a customer's own terms come before the default", () => {
  assert.deepEqual(termsFor(NO_TERMS, inDays(15)), inDays(15));
  assert.deepEqual(termsFor(inDays(0), inDays(15)), inDays(0), "due upon receipt is a choice, not nothing");
  assert.deepEqual(termsFor(month, inDays(15)), month);
});

test("the list in Settings", () => {
  assert.deepEqual(termsChoices("30, 7 0,7"), [0, 7, 30]);
  for (const wrong of ["", "7, x", "400", 7]) assert.equal(termsChoices(wrong), null);
});
