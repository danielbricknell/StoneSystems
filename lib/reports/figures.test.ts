import assert from "node:assert/strict";
import { test } from "node:test";
import { ageGroup, dueGroup, lateBy, perHour, shareRevenue, taxOf, taxOfPayments, visitOf, type TaxedInvoice } from "./figures";
import { rangeFor } from "./ranges";

const invoice = (changes: Partial<TaxedInvoice> = {}): TaxedInvoice => ({
  discountType: null,
  discountValue: null,
  taxName: "Mecklenburg",
  taxRate: 7.25,
  sharedDiscount: true,
  lineItems: [
    { lineTotal: 100, taxable: true },
    { lineTotal: 50, taxable: false },
  ],
  payments: [],
  ...changes,
});
const sums = (parts: ReturnType<typeof taxOfPayments>) =>
  (["taxable", "tax", "nonTaxable"] as const).map((key) => Math.round(parts.reduce((sum, part) => sum + part[key], 0) * 100) / 100);

test("late invoices go in groups of 30 days", () => {
  assert.deepEqual([1, 29, 30, 59, 60, 90, 91, 400].map(ageGroup), [
    "under30", "under30", "30to60", "30to60", "60to90", "60to90", "over90", "over90",
  ]);
});

test("how late, in Jobber's words", () => {
  // From its Aged receivables on December 31, 2026.
  assert.deepEqual([1, 21, 27, 50, 119, 268, 299].map(lateBy), [
    "1 day", "21 days", "27 days", "about 2 months", "4 months", "9 months", "10 months",
  ]);
});

test("an invoice due today isn't late", () => {
  const today = "2026-12-31";
  assert.deepEqual(
    ["2026-12-30", today, "2027-01-07", "2027-01-08", "2027-01-30", "2027-01-31"].map((day) => dueGroup(day, today)),
    ["late", "today", "within7", "7to30", "7to30", "over30"],
  );
});

test("only taxable lines count as taxed, after the discount", () => {
  assert.deepEqual(taxOf(invoice()), { taxable: 100, tax: 7.25, nonTaxable: 50, total: 157.25 });
  assert.equal(taxOf(invoice({ discountType: "percent", discountValue: 10 })).taxable, 90);
  assert.deepEqual(taxOf(invoice({ taxName: null, taxRate: null })), { taxable: 0, tax: 0, nonTaxable: 150, total: 150 });
});

test("a copied invoice keeps the tax it was billed with", () => {
  assert.equal(taxOf(invoice({ taxAmount: 7.26 })).tax, 7.26);
});

test("part payments come to exactly the tax of the invoice", () => {
  const parts = taxOfPayments(
    invoice({
      payments: [
        { amount: 52.42, paidOn: "2026-12-01" },
        { amount: 52.41, paidOn: "2026-12-20" },
        { amount: 52.42, paidOn: "2026-11-01" },
      ],
    }),
  );
  assert.deepEqual(parts.map((part) => part.paidOn), ["2026-11-01", "2026-12-01", "2026-12-20"]);
  assert.deepEqual(sums(parts), [100, 7.25, 50]);
});

test("what's paid above the total isn't taxed, and a refund takes tax back", () => {
  assert.deepEqual(sums(taxOfPayments(invoice({ payments: [{ amount: 200, paidOn: "2026-12-01" }] }))), [100, 7.25, 92.75]);
  const [, refund] = taxOfPayments(
    invoice({
      payments: [
        { amount: 157.25, paidOn: "2026-11-01" },
        { amount: -157.25, paidOn: "2026-12-01" },
      ],
    }),
  );
  assert.deepEqual([refund!.taxable, refund!.tax, refund!.nonTaxable], [-100, -7.25, -50]);
});

test("revenue is shared by time, or equally without any", () => {
  assert.deepEqual([...shareRevenue(100, ["a", "b"], new Map([["a", 60], ["b", 180]])).values()], [25, 75]);
  assert.deepEqual([...shareRevenue(100, ["a", "b", "c"], new Map()).values()], [100 / 3, 100 / 3, 100 / 3]);
  // Someone who tracked time without being on the visits gets nothing.
  assert.deepEqual([...shareRevenue(100, ["a"], new Map([["z", 60]]))], [["a", 100]]);
  assert.equal(shareRevenue(100, [], new Map()).size, 0);
});

test("time belongs to that person's visit on the day, the nearest of several", () => {
  const visit = (name: string, day: string, hour: number, team: string[]) => ({ name, start: new Date(`${day}T${hour}:00:00Z`), day, lastDay: day, team });
  const visits = [visit("early", "2026-12-14", 13, ["a", "b"]), visit("late", "2026-12-14", 19, ["a"]), visit("next", "2026-12-15", 13, ["a"])];
  const at = (userId: string, day: string, hour: number) => visitOf(visits, { userId, clockIn: new Date(`${day}T${hour}:00:00Z`), day })?.name;
  assert.deepEqual([at("a", "2026-12-14", 14), at("a", "2026-12-14", 18), at("b", "2026-12-14", 18), at("a", "2026-12-15", 20)], ["early", "late", "early", "next"]);
  assert.deepEqual([at("c", "2026-12-14", 14), at("a", "2026-12-16", 14)], [undefined, undefined]);
});

test("no hours or no revenue, no revenue per hour", () => {
  assert.equal(perHour(0, 90), null);
  assert.equal(perHour(100, 0), null);
  assert.equal(perHour(100, 90), 66.67);
});

test("date ranges are whole Eastern days, and a custom one can be given either way round", () => {
  const today = "2026-12-31"; // a Thursday
  assert.deepEqual(rangeFor("last30", "", "", "sunday", today), { from: "2026-12-01", to: today });
  assert.deepEqual(rangeFor("lastmonth", "", "", "sunday", today), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(rangeFor("lastweek", "", "", "sunday", today), { from: "2026-12-20", to: "2026-12-26" });
  assert.deepEqual(rangeFor("last12", "", "", "sunday", today), { from: "2026-01-01", to: today });
  assert.deepEqual(rangeFor("custom", "2026-05-09", "2026-05-01", "sunday", today), { from: "2026-05-01", to: "2026-05-09" });
  assert.deepEqual(rangeFor("all", "", "", "sunday", today), { from: null, to: null });
});
