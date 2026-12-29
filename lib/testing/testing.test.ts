import assert from "node:assert/strict";
import { test } from "node:test";
import { addressText, jobDiscount, jobStatus, mapLine, mapPricing, mapQuoteLine, mapVisitTimes, roundedLines, wholeNumber } from "./map";
import { CAUSES, compareJobStatus, compareTotals, compareVisitStatus, partsOfRate } from "./compare";
import { nextFinding, type Finding } from "./findings";

const line = (over = {}) => ({ name: "CAM-1", description: "Camera", quantity: 1, unitPrice: 10, unitCost: null, taxable: true, ...over });
const taxed = (taxable: number, untaxed: number) => [
  { lineTotal: taxable, taxable: true },
  { lineTotal: untaxed, taxable: false },
];
const pricing = (taxRate: number, percent: number | null = null) =>
  ({ discountType: percent ? "percent" : null, discountValue: percent, taxName: "NC", taxRate }) as const;

test("lines: name first, and our own line total", () => {
  assert.equal(mapLine(line()).description, "CAM-1: Camera");
  assert.equal(mapLine(line({ description: " " })).description, "CAM-1");
  assert.equal(mapLine(line({ quantity: 750, unitPrice: 0.3 })).lineTotal, 225);
  assert.deepEqual(roundedLines([line(), line({ quantity: 0.1 + 0.2 }), line({ unitPrice: 0.4125 }), line({ unitPrice: 0.41255 })]), ["CAM-1: 1 x 0.41255"]);
});

test("optional quote lines: in only when chosen", () => {
  const flags = (over = {}) => { const { optional, selected } = mapQuoteLine(line(over)); return [optional, selected]; };
  assert.deepEqual(flags(), [false, true]);
  assert.deepEqual(flags({ optional: false, recommended: false }), [false, true]);
  assert.deepEqual(flags({ optional: true, recommended: true }), [true, true]);
  assert.deepEqual(flags({ optional: true, recommended: false }), [true, false]);
  assert.deepEqual(flags({ optional: true, recommended: null }), [true, false]);
});

test("discount and tax", () => {
  assert.deepEqual(mapPricing({ discount: { rate: 20, type: "Percent" }, taxDetails: { totalTaxRate: { name: "Wake", tax: 7.25 } } }), {
    discountType: "percent", discountValue: 20, taxName: "Wake", taxRate: 7.25,
  });
  assert.equal(mapPricing({ discount: { rate: 50, type: "Unit" }, taxDetails: null }).discountType, "amount");
  assert.equal(mapPricing({ discount: null, taxDetails: { totalTaxRate: { name: "None", tax: 0 } } }).taxName, null);
});

test("addresses, numbers and job status", () => {
  assert.equal(addressText({ street1: "1 Main St", street2: "", city: "Raleigh", province: "NC", postalCode: "27601" }), "1 Main St, Raleigh, NC 27601");
  assert.equal(addressText({ street1: "", city: null }), null);
  assert.equal(wholeNumber("1505"), 1505);
  assert.equal(wholeNumber("1505-A"), null);
  assert.equal(jobStatus({ jobStatus: "archived", completedAt: null, startAt: null }), "closed");
  assert.equal(jobStatus({ jobStatus: "requires_invoicing", completedAt: "2026-12-01T00:00:00Z", startAt: null }), "completed");
  assert.equal(jobStatus({ jobStatus: "late", completedAt: null, startAt: "2026-12-01T05:00:00Z" }), "scheduled");
});

test("all-day visits keep their Eastern day, also when the clocks change", () => {
  for (const [startAt, endAt, start, end] of [
    ["2026-12-29T05:00:00Z", "2026-12-30T04:59:59Z", "2026-12-29T05:00:00.000Z", "2026-12-30T04:59:59.000Z"],
    ["2026-03-08T05:00:00Z", "2026-03-09T03:59:59Z", "2026-03-08T05:00:00.000Z", "2026-03-09T03:59:59.000Z"],
    ["2026-11-01T04:00:00Z", "2026-11-02T04:59:59Z", "2026-11-01T04:00:00.000Z", "2026-11-02T04:59:59.000Z"],
  ] as const) {
    const times = mapVisitTimes({ allDay: true, startAt, endAt });
    assert.ok(times.startTime && times.endTime);
    assert.equal(times.startTime.toISOString(), start);
    assert.equal(times.endTime.toISOString(), end);
  }
  // Jobber says "all day" for a visit without a date.
  assert.deepEqual(mapVisitTimes({ allDay: true, startAt: null, endAt: null }), { startTime: null, endTime: null, allDay: false });
});

test("the real differences found by hand are recognised", () => {
  // Invoice #2406: 20% off, Jobber's older discount rule.
  const [old] = compareTotals(taxed(42694, 15809.2), pricing(8.25, 20), { subtotal: 58503.2, discount: 11700.64, tax: 3522.26, total: 50324.82 });
  assert.deepEqual(old, { field: "Tax", theirs: "$3,522.26", ours: "$2,817.80", cause: CAUSES.oldDiscount });
  // Job #790: a cent, from rounding state and county by themselves.
  const [cent] = compareTotals(taxed(2589, 1250), pricing(7.25), { total: 4026.71 }, [4.75, 2, 0.5]);
  assert.equal(cent!.field, "Total");
  assert.equal(cent!.cause, CAUSES.rounding);
  // The same cent without knowing the parts, or a real mistake, isn't explained away.
  assert.equal(compareTotals(taxed(2589, 1250), pricing(7.25), { total: 4026.71 })[0]!.cause, undefined);
  assert.equal(compareTotals(taxed(2589, 1250), pricing(7.25), { total: 4030 }, [4.75, 2, 0.5])[0]!.cause, undefined);
  assert.deepEqual(compareTotals(taxed(2589, 1250), pricing(7.25), { total: 4026.7 }), []);
});

test("statuses", () => {
  const now = new Date("2026-12-29T17:00:00Z");
  const visit = (day: string, status = "scheduled") => ({ startTime: new Date(`${day}T14:00:00Z`), endTime: new Date(`${day}T16:00:00Z`), status });
  const job = (...appointments: ReturnType<typeof visit>[]) => ({ status: "scheduled", scheduledStart: null, scheduledEnd: null, appointments });
  assert.deepEqual(compareJobStatus(job(visit("2026-12-28")), "late", now), []);
  assert.deepEqual(compareJobStatus(job(visit("2026-12-30")), "late", now), [{ field: "Status", theirs: "Late", ours: "Upcoming" }]);
  assert.equal(compareJobStatus(job(visit("2026-12-30")), "on_hold", now)[0]!.theirs, "on hold");
  assert.deepEqual(compareJobStatus({ ...job(), status: "closed" }, "archived", now), []);
  const undated = { startTime: null, endTime: null, status: "scheduled" };
  assert.deepEqual(compareJobStatus({ ...job(), appointments: [undated] }, "unscheduled", now), []);
  assert.deepEqual(compareVisitStatus(undated, "UNSCHEDULED", now), []);
  assert.deepEqual(compareVisitStatus({ ...undated, status: "done" }, "COMPLETED", now), []);
  const past = new Date("2026-12-08T14:00:00Z");
  assert.deepEqual(compareJobStatus({ ...job(), scheduledStart: past, scheduledEnd: past }, "active", now), []);
  assert.deepEqual(compareVisitStatus(visit("2026-12-28", "done"), "COMPLETED", now), []);
  assert.deepEqual(compareVisitStatus(visit("2026-12-29"), "ACTIVE", now), []);
  assert.equal(compareVisitStatus(visit("2026-12-28"), "COMPLETED", now)[0]!.ours, "Late");
});

test("what happens to a row after each comparison", () => {
  const diff = { field: "Total", theirs: "$2.00", ours: "$1.00" };
  const row = (over: Partial<Finding> = {}): Finding => ({ status: "new", theirs: "$2.00", ours: "$1.00", explainedTheirs: null, explainedOurs: null, ...over });
  const explained = row({ status: "explained", explainedTheirs: "$2.00", explainedOurs: "$1.00" });
  assert.equal(nextFinding(null, null, true), null);
  assert.equal(nextFinding(null, diff, true)!.status, "new");
  assert.equal(nextFinding(null, { ...diff, cause: "why" }, true)!.status, "explained");
  assert.equal(nextFinding(row(), diff, true), null);
  assert.equal(nextFinding(row({ status: "looking" }), { ...diff, ours: "$1.50" }, true)!.status, "looking");
  assert.equal(nextFinding(row(), null, true)!.status, "fixed");
  assert.equal(nextFinding(row(), null, false), null, "an unfinished copy fixes nothing");
  assert.equal(nextFinding(row({ status: "fixed" }), diff, true)!.status, "new");
  assert.equal(nextFinding(explained, diff, true), null);
  assert.equal(nextFinding(explained, { ...diff, theirs: "$3.00" }, true)!.status, "new");
  assert.equal(nextFinding(explained, { ...diff, cause: "why" }, true), null, "a note isn't repeated");
});

test("the parts of a tax rate, also from before one was added", () => {
  assert.deepEqual(partsOfRate(7.25, [4.75, 2, 0.5]), [4.75, 2, 0.5]);
  assert.deepEqual(partsOfRate(7.25, [2, 1, 0.5, 4.75]), [2, 0.5, 4.75]);
  assert.deepEqual(partsOfRate(7.25, [], [4.75, 2, 0.5]), [4.75, 2, 0.5]);
  assert.deepEqual(partsOfRate(6, [4.75, 2, 0.5]), []);
});

test("a job's discount: the quote's when it fits, else what was taken off", () => {
  const lines = [{ lineTotal: 100, taxable: true }];
  const taxDetails = { totalTaxAmount: 5, totalTaxRate: { name: "T", tax: 5 } };
  const quote = { discountType: "percent" as const, discountValue: 10 };
  assert.deepEqual(jobDiscount(lines, { total: 95, taxDetails }, quote), { discountType: "percent", discountValue: 10 });
  assert.deepEqual(jobDiscount(lines, { total: 85, taxDetails }, quote), { discountType: "amount", discountValue: 20 });
  assert.deepEqual(jobDiscount(lines, { total: 105, taxDetails }, quote), { discountType: null, discountValue: null });
});
