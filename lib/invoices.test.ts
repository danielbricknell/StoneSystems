import assert from "node:assert/strict";
import { test } from "node:test";
import { combineJobs } from "./invoices";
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
