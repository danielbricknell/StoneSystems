import assert from "node:assert/strict";
import { test } from "node:test";
import { lastDayAfter } from "./recurrence";
import { describeFrequency, perVisit, readBilling, reminderDays, reminderIsOpen, storedBilling, visitsToBill } from "./recurring-billing";
import { totalsFor } from "./totals";
import { jobListStatus } from "./work-status";

const term = { start: "2026-12-30", last: lastDayAfter("2026-12-30", 6, "month") };

test("Jobber's own example: month ends for 6 months from Dec 30, 2026", () => {
  const days = reminderDays({ frequency: "month_end", repeat: null }, term);
  assert.deepEqual([days.length, days[0], days.at(-1)], [7, "2026-12-31", "2027-06-30"]);
  assert.equal(days[2], "2027-02-28");
});

test("other ways of billing", () => {
  assert.deepEqual(reminderDays({ frequency: "custom", repeat: { every: 3, unit: "month", weekdays: [] } }, term), ["2026-12-30", "2027-03-30"]);
  for (const frequency of ["visit", "needed", "close"] as const) assert.deepEqual(reminderDays({ frequency, repeat: null }, term), []);
  assert.equal(describeFrequency({ type: "visit", frequency: "custom", repeat: { every: 2, unit: "week", weekdays: [1] } }, term.start), "Every 2 weeks on Monday");
});

test("what's stored", () => {
  assert.deepEqual(storedBilling(null), { type: "visit", frequency: "needed", repeat: null });
  assert.equal(readBilling({ type: "fixed", frequency: "sometimes" }), null);
  assert.equal(readBilling({ type: "fixed", frequency: "custom" }), null);
  assert.equal(readBilling({ type: "fixed", frequency: "custom", repeat: { every: 0, unit: "week" } }), null);
  assert.deepEqual(readBilling({ type: "fixed", frequency: "month_end", repeat: { every: 1 } }), { type: "fixed", frequency: "month_end", repeat: null });
});

test("an invoice for several visits is that many times the job's price", () => {
  const lines = [{ quantity: 1, lineTotal: 100, taxable: true }, { quantity: 2, lineTotal: 50, taxable: false }];
  const pricing = { discountType: "amount" as const, discountValue: 10, taxName: "NC", taxRate: 7.25, taxParts: [], taxAmount: 7 };
  const { lines: billed, pricing: all } = perVisit(lines, pricing, ["2027-01-06", "2027-01-13", null]);
  assert.equal(billed.length, 6);
  assert.deepEqual([billed[0]!.serviceDate, billed[5]!.serviceDate], ["2027-01-06", null]);
  assert.deepEqual(totalsFor(billed, all), { subtotal: 450, discount: 30, tax: 21.75, total: 441.75 });
});

test("a visit is billed once, and again when its invoice is void", () => {
  const visit = (status: string, ...invoices: string[]) => ({ status, invoices: invoices.map((s) => ({ status: s })) });
  const visits = [visit("done"), visit("done", "draft"), visit("done", "void"), visit("done", "void", "sent"), visit("scheduled")];
  assert.deepEqual(visitsToBill(visits), [visits[0], visits[2]]);
  assert.equal(reminderIsOpen({ dismissedAt: null, invoice: { status: "void" } }), true);
  assert.equal(reminderIsOpen({ dismissedAt: null, invoice: { status: "paid" } }), false);
  assert.equal(reminderIsOpen({ dismissedAt: new Date(), invoice: null }), false);
});

test("a job requires invoicing from the day a reminder is due", () => {
  const now = new Date("2026-12-31T04:00:00Z"); // still Dec 30 in the Eastern time zone
  const job = { type: "recurring", status: "scheduled", scheduledStart: null, scheduledEnd: null, appointments: [], invoiceReminders: [{ dueOn: "2026-12-31" }] };
  assert.equal(jobListStatus(job, now), "unscheduled");
  assert.equal(jobListStatus(job, new Date("2026-12-31T05:00:00Z")), "requires_invoicing");
  assert.equal(jobListStatus({ ...job, status: "closed" }, new Date("2027-01-05T05:00:00Z")), "archived");
});
