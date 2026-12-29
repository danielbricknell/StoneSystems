import assert from "node:assert/strict";
import { test } from "node:test";
import { money, unitMoney } from "./money";
import { countedLines, lineAmount, totalsFooter, totalsFor } from "./totals";

test("a line's amount is right to the cent, also with a fine price", () => {
  assert.equal(lineAmount(200, 0.4125), 82.5);
  assert.equal(lineAmount(3, 0.415), 1.25); // 1.245, which a computer holds as a bit less
  assert.equal(lineAmount(750, 0.3), 225);
});

test("a price shows more decimals only when it has them", () => {
  assert.deepEqual([12.5, 0.4125, 0.125, 3995].map((n) => unitMoney(n)), ["$12.50", "$0.4125", "$0.125", "$3,995.00"]);
  assert.equal(money(0.4125), "$0.41");
});

test("only the optional lines that were chosen count", () => {
  const line = (lineTotal: number, optional: boolean, selected: boolean) => ({ lineTotal, taxable: true, optional, selected });
  const lines = [line(100, false, true), line(40, true, true), line(25, true, false)];
  const pricing = { discountType: "percent" as const, discountValue: 10, taxName: "NC", taxRate: 10 };
  assert.deepEqual(totalsFor(countedLines(lines), pricing), { subtotal: 140, discount: 14, tax: 12.6, total: 138.6 });
});

test("a tax that was already billed isn't worked out again", () => {
  const pricing = { discountType: null, discountValue: null, taxName: "NC", taxRate: 7.25, taxAmount: 2.1 };
  assert.deepEqual(totalsFor([{ lineTotal: 30, taxable: true }], pricing), { subtotal: 30, discount: 0, tax: 2.1, total: 32.1 });
  assert.equal(totalsFor([{ lineTotal: 30, taxable: true }], { ...pricing, taxAmount: 0 }).tax, 0);
  assert.equal(totalsFor([{ lineTotal: 30, taxable: true }], { ...pricing, taxAmount: null }).tax, 2.18);
});

test("billed tax shows, also when the tax has no name", () => {
  const pricing = { discountType: null, discountValue: null, taxName: null, taxRate: null, taxAmount: 2.1 };
  const rows = totalsFooter(totalsFor([{ lineTotal: 30, taxable: true }], pricing), pricing);
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [["Subtotal", "$30.00"], ["Tax", "$2.10"], ["Total", "$32.10"]]);
});
