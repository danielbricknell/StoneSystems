import assert from "node:assert/strict";
import { test } from "node:test";
import { combineJobs, invoiceBalance, invoiceDisplayStatus, invoiceIsOwed, invoicePaid } from "./invoices";
import { totalsFor } from "./totals";

const line = (lineTotal: number, taxable = true) => ({ lineTotal, taxable });
const job = (lineItems: ReturnType<typeof line>[], over = {}) => ({ lineItems, discountType: null, discountValue: null, taxName: "NC", taxRate: 7.25, ...over });
const total = (jobs: Parameters<typeof combineJobs>[0]) => {
  const { lines, pricing } = combineJobs(jobs)!;
  return totalsFor(lines, pricing);
};

test("two jobs with the same tax make one invoice", () => {
  assert.deepEqual(total([job([line(100)]), job([line(50, false)])]), { subtotal: 150, discount: 0, tax: 7.25, total: 157.25 });
});

test("a job without tax stays without it", () => {
  assert.equal(total([job([line(100)]), job([line(50)], { taxName: null, taxRate: null })]).tax, 7.25);
});

test("the invoice for a job shares the discount, and keeps the parts of the rate", () => {
  const off = { discountType: "amount" as const, discountValue: 50, taxRate: 10, taxParts: [4.75, 5.25] };
  const { pricing } = combineJobs([job([line(100), line(100, false)], off)])!;
  assert.deepEqual([pricing.sharedDiscount, pricing.taxParts], [true, [4.75, 5.25]]);
  assert.equal(totalsFor([line(100), line(100, false)], pricing).total, 157.5);
});

test("jobs taxed at different rates can't share an invoice", () => {
  assert.equal(combineJobs([job([line(100)]), job([line(50)], { taxRate: 6.75 })]), null);
});

test("discounts that would change the tax can't share an invoice", () => {
  const half = { discountType: "percent" as const, discountValue: 50 };
  assert.equal(combineJobs([job([line(1000)], half), job([line(1000, false)])]), null);
  assert.equal(combineJobs([job([line(1000)]), job([line(1000, false)], half)]), null);
});

test("a cent of rounding doesn't keep jobs apart", () => {
  const ten = { discountType: "percent" as const, discountValue: 10 };
  assert.ok(combineJobs([job([line(10.05)], ten), job([line(10.05)], ten), job([line(0.07)], ten)]));
});

test("discounts: the same percent stays one, otherwise they're added up", () => {
  const ten = { discountType: "percent" as const, discountValue: 10 };
  assert.equal(combineJobs([job([line(100)], ten), job([line(50)], ten)])!.pricing.discountType, "percent");
  assert.equal(total([job([line(100)], ten), job([line(50)], ten)]).discount, 15);
  assert.equal(total([job([line(100)], ten), job([line(50)], { discountType: "amount", discountValue: 5 })]).discount, 15);
});

test("jobs that only differ in how parts of the tax are rounded can share an invoice", () => {
  const parts = { taxParts: [4.75, 2, 0.5] };
  assert.equal(total([job([line(102.59)], parts), job([line(4472.71)], parts)]).total, 4907.02); // 4,906.99 apart
});

test("nothing is owed on bad debt, but what was paid stays", () => {
  const invoice = { status: "bad_debt", total: 100, dueDate: "2026-01-01", payments: [{ amount: 40 }] };
  assert.deepEqual([invoiceBalance(invoice), invoicePaid(invoice), invoiceIsOwed(invoice)], [0, 40, false]);
  assert.equal(invoiceDisplayStatus(invoice, "2026-12-30"), "bad_debt");
});
