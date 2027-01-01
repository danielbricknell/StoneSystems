import assert from "node:assert/strict";
import { test } from "node:test";
import { addressText, invoiceFacts, jobType, quoteStatus, requestStatus, jobDiscount, jobStatus, mapLine, mapPayments, mapPricing, mapQuoteLine, mapSchedule, mapTime, mapVisitTimes, partsOfRate, roundedLines, sharesDiscount, wholeNumber } from "./map";
import { compareHours, compareInvoice, compareJobStatus, compareTotals, compareVisitStatus, compareQuickBooks, compareRequestStatus, matchByNumber, paymentsToBring } from "./compare";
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
    discountType: "percent", discountValue: 20, taxName: "Wake", taxRate: 7.25, taxParts: [],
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
  // Invoice #2061: Jobber's total is two cents more than its own figures make.
  const lines = [...taxed(596.5, 298.23)];
  const theirs = { subtotal: 894.73, discount: 87.98, tax: 43.24, total: 850.01 };
  const off = { discountType: "amount" as const, discountValue: 87.98, taxName: "NC", taxRate: 7.25, taxAmount: 43.24 };
  assert.deepEqual(compareTotals(lines, off, theirs), [{ field: "Total", theirs: "$850.01", ours: "$849.99" }]);
  assert.deepEqual(compareTotals(lines, { ...off, billedTotal: 850.01 }, theirs), []);
});

test("which discount rule an invoice was made with", () => {
  const lines = taxed(42694, 15809.2);
  const worked = { ...pricing(8.25, 20), taxParts: [2, 1, 0.5, 4.75] };
  assert.equal(sharesDiscount(lines, worked, 3522.26), false);
  assert.equal(sharesDiscount(lines, worked, 2817.8), true);
  assert.equal(sharesDiscount(lines, { ...worked, discountType: null, discountValue: null }, 3522.26), true, "without a discount it's the new rule");
});

test("statuses", () => {
  const now = new Date("2026-12-29T17:00:00Z");
  const visit = (day: string, status = "scheduled") => ({ startTime: new Date(`${day}T14:00:00Z`), endTime: new Date(`${day}T16:00:00Z`), status });
  const job = (...appointments: ReturnType<typeof visit>[]) => ({ type: "one_off", status: "scheduled", scheduledStart: null, scheduledEnd: null, appointments });
  assert.deepEqual(compareJobStatus(job(visit("2026-12-28")), "late", now), []);
  assert.deepEqual(compareJobStatus(job(visit("2026-12-30")), "late", now), [{ field: "Status", theirs: "Late", ours: "Upcoming" }]);
  assert.equal(compareJobStatus(job(visit("2026-12-30")), "on_hold", now)[0]!.theirs, "on hold");
  assert.deepEqual(compareJobStatus({ ...job(), status: "closed" }, "archived", now), []);
  assert.deepEqual(compareJobStatus({ ...job(), status: "completed" }, "requires_invoicing", now), []);
  assert.equal(compareJobStatus({ ...job(), status: "completed" }, "archived", now)[0]!.ours, "Requires invoicing");
  const undated = { startTime: null, endTime: null, status: "scheduled" };
  assert.deepEqual(compareJobStatus({ ...job(), appointments: [undated] }, "unscheduled", now), []);
  assert.deepEqual(compareVisitStatus(undated, "UNSCHEDULED", now), []);
  assert.deepEqual(compareVisitStatus({ ...undated, status: "done" }, "COMPLETED", now), []);
  const past = new Date("2026-12-08T14:00:00Z");
  assert.deepEqual(compareJobStatus({ ...job(), scheduledStart: past, scheduledEnd: past }, "action_required", now), []);
  assert.deepEqual(compareJobStatus({ ...job(), type: "recurring", scheduledStart: past, scheduledEnd: now }, "active", now), []);
  assert.deepEqual(compareVisitStatus(visit("2026-12-28", "done"), "COMPLETED", now), []);
  assert.deepEqual(compareVisitStatus(visit("2026-12-29"), "ACTIVE", new Date("2026-12-29T15:00:00Z")), []);
  assert.equal(compareVisitStatus(visit("2026-12-28"), "COMPLETED", now)[0]!.ours, "Late");
  // Over at 11 AM Eastern: the visit is late, its job only tomorrow.
  assert.deepEqual(compareVisitStatus(visit("2026-12-29"), "LATE", now), []);
  assert.deepEqual(compareJobStatus(job(visit("2026-12-29")), "today", now), []);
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

test("invoices: dates are Eastern days, and only draft, sent or void is taken over", () => {
  const invoice = { invoiceStatus: "past_due", issuedDate: "2026-12-22T02:30:00Z", dueDate: "2027-01-05T05:00:00Z", subject: " Cameras ", message: null };
  assert.deepEqual(invoiceFacts(invoice), { status: "sent", issueDate: "2026-12-21", dueDate: "2027-01-05", termsDays: 15, termsEnd: null, subject: "Cameras", message: null });
  assert.equal(invoiceFacts({ ...invoice, invoiceStatus: "paid" }).status, "sent", "paid follows from the payments");
  assert.equal(invoiceFacts({ ...invoice, invoiceStatus: "voided" }).status, "void");
  assert.deepEqual([invoiceFacts({ ...invoice, invoiceStatus: "draft", issuedDate: null }).status, invoiceFacts({ ...invoice, issuedDate: null }).termsDays], ["draft", null]);
});

test("an invoice's terms: Jobber's days, else what the dates say", () => {
  const terms = (issued: string | null, due: string | null, invoiceNet?: number | null) => {
    const { termsDays, termsEnd } = invoiceFacts({ invoiceStatus: "draft", issuedDate: issued && `${issued}T17:00:00Z`, dueDate: due && `${due}T17:00:00Z`, invoiceNet, subject: null, message: null });
    return termsEnd ?? termsDays;
  };
  assert.equal(terms(null, null, 30), 30, "a draft has them too");
  assert.equal(terms("2026-12-16", "2026-12-31", 15), 15);
  assert.equal(terms("2026-12-16", "2026-12-31"), 15, "15 days, not the end of the month");
  assert.equal(terms("2026-12-10", "2026-12-31", null), "month");
  assert.equal(terms("2026-12-10", "2027-01-31", 0), "next_month");
  assert.equal(terms("2026-12-10", "2026-12-20", 15), 15, "another due date was typed in");
  assert.equal(terms("2026-12-10", "2026-12-20"), 10);
});

test("payments: money in, refunds taken off, other adjustments left out", () => {
  const record = (adjustmentType: string, amount: number) => ({ id: adjustmentType, amount, entryDate: "2026-12-25T02:00:00Z", adjustmentType });
  assert.deepEqual(
    mapPayments([record("PAYMENT", 100), record("DEPOSIT", 20), record("REFUND", 30), record("REFUND", -5), record("INVOICE", 90), record("PAYMENT", 0)]).map((p) => [p.amount, p.paidOn]),
    [[100, "2026-12-24"], [20, "2026-12-24"], [-30, "2026-12-24"], [-5, "2026-12-24"]],
  );
});

test("hours: on a job or in a category, and compared in minutes", () => {
  const entry = { startAt: "2026-12-21T13:00:00Z", endAt: "2026-12-21T14:30:20Z", finalDuration: 5420, ticking: false, label: null, timeSheetCategory: "DRIVING", note: null, labourRate: 25, approved: true };
  assert.equal(mapTime(entry, null).category, "Driving");
  assert.equal(mapTime({ ...entry, label: "Shop work", timeSheetCategory: "CUSTOM" }, null).category, "Shop work");
  assert.equal(mapTime({ ...entry, timeSheetCategory: null }, null).category, "General");
  const onJob = mapTime(entry, "job-id");
  assert.equal(onJob.onVisit, false, "no title of a visit: only on the job");
  assert.deepEqual([mapTime({ ...entry, label: "Panel batteries" }, "job-id").onVisit, mapTime({ ...entry, label: "Shop work" }, null).onVisit], [true, false]);
  assert.deepEqual([onJob.jobId, onJob.category, onJob.approvalStatus, onJob.laborRate], ["job-id", null, "approved", 25]);
  assert.equal(mapTime({ ...entry, endAt: null }, null).clockOut.toISOString(), "2026-12-21T14:30:20.000Z", "worked out from how long it was");
  const ours = { clockIn: new Date(entry.startAt), clockOut: new Date(entry.endAt), breakMinutes: null };
  assert.deepEqual(compareHours(ours, 5420), []);
  assert.deepEqual(compareHours(ours, 3600), [{ field: "Hours", theirs: "1h 0m", ours: "1h 30m" }]);
});

test("a request's and a quote's status, and the type of a job", () => {
  assert.deepEqual(["new", "converted", "archived", "needs_approval", "overdue"].map(requestStatus), ["new", "converted", "archived", "new", "new"]);
  const none = { status: "new", assessment: null };
  assert.deepEqual(compareRequestStatus({ status: "archived", assessment: null }, "archived"), []);
  assert.deepEqual(compareRequestStatus(none, "archived"), [{ field: "Status", theirs: "Archived", ours: "New" }]);
  assert.deepEqual(compareRequestStatus(none, "assessment_completed"), [{ field: "Status", theirs: "Assessment complete", ours: "New" }]);
  assert.deepEqual(compareRequestStatus({ status: "new", assessment: { startTime: null, endTime: null, completedAt: new Date() } }, "assessment_completed"), []);
  assert.deepEqual(compareRequestStatus(none, "needs_approval"), [{ field: "Status", theirs: "Needs approval", ours: "New" }]);
  assert.deepEqual(["changes_requested", "archived", "awaiting_response"].map(quoteStatus), ["changes_requested", "expired", "sent"]);
  assert.deepEqual([jobType("ONE_OFF"), jobType("RECURRING")], ["one_off", "recurring"]);
});

test("an invoice's balance and status", () => {
  const ours = (over = {}) => ({ status: "sent", total: 100, dueDate: "2026-12-20", payments: [] as { amount: number }[], ...over });
  const theirs = (invoiceStatus: string, invoiceBalance = 100) => ({ invoiceStatus, amounts: { invoiceBalance, total: 100 } });
  const today = "2026-12-29";
  assert.deepEqual(compareInvoice(ours(), theirs("past_due"), today), []);
  assert.deepEqual(compareInvoice(ours({ dueDate: "2027-01-05" }), theirs("awaiting_payment"), today), []);
  assert.deepEqual(compareInvoice(ours({ dueDate: "2027-01-05" }), theirs("sent_not_due"), today), []);
  assert.deepEqual(compareInvoice(ours({ status: "void" }), theirs("voided", 0), today), []);
  assert.deepEqual(compareInvoice(ours({ status: "paid", payments: [{ amount: 100 }] }), theirs("paid", 0), today), []);
  // Marked as paid in Jobber without a payment: Jobber still shows the amount.
  assert.deepEqual(compareInvoice(ours({ status: "paid" }), theirs("paid", 100), today), []);
  assert.deepEqual(compareInvoice(ours(), theirs("paid", 100), today), [{ field: "Status", theirs: "Paid", ours: "Past due" }]);
  assert.deepEqual(compareInvoice(ours({ status: "paid", payments: [{ amount: 100 }] }), theirs("paid", 100), today)[0]!.field, "Balance");
  assert.deepEqual(compareInvoice(ours(), theirs("paid", 0), today)[0], { field: "Balance", theirs: "$0.00", ours: "$100.00" });
  assert.deepEqual(compareInvoice(ours(), theirs("awaiting_payment"), today), [{ field: "Status", theirs: "Awaiting payment", ours: "Past due" }]);
  assert.deepEqual(compareInvoice(ours({ status: "bad_debt" }), theirs("bad_debt"), today), []);
  assert.deepEqual(compareInvoice(ours({ status: "bad_debt", payments: [{ amount: 40 }] }), theirs("bad_debt", 0), today), []);
  // A total that's off by a known cent makes the balance off by the same cent: one row is enough.
  assert.deepEqual(compareInvoice(ours({ total: 100.01 }), theirs("past_due"), today), []);
});

test("the real QuickBooks: the right invoice, and no payment counted twice", () => {
  const theirs = (Id: string, DocNumber: string, TotalAmt: number, TxnDate = "2026-01-01") => ({ Id, DocNumber, TotalAmt, Balance: 0, TxnDate });
  const matched = matchByNumber(
    [{ id: "a", number: 7, total: 10 }, { id: "b", number: 8, total: 10 }, { id: "c", number: 9, total: 10 }],
    [theirs("1", "7", 99, "2026-02-01"), theirs("2", " 7", 10), theirs("3", "8", 5), theirs("4", "8", 6, "2026-03-01"), theirs("5", "9-A", 10)],
  );
  assert.deepEqual([...matched].map(([id, t]) => [id, t.Id]), [["a", "2"], ["b", "4"]]);

  const q = [{ id: "x", amount: 10 }, { id: "y", amount: 20 }, { id: "z", amount: 10 }];
  assert.deepEqual(paymentsToBring([], q), ["x", "y", "z"]);
  assert.deepEqual(paymentsToBring([10, 20], q), ["z"]);
  assert.deepEqual(paymentsToBring([10, 20, 10], q), []);
  assert.deepEqual(paymentsToBring([30], q), [], "one of 30 here and 10 + 20 there");
  assert.deepEqual(paymentsToBring([], [{ id: "x", amount: 0 }]), []);
});

test("an invoice against the real QuickBooks", () => {
  const ours = (over = {}) => ({ status: "sent", total: 100, dueDate: "2026-12-20", payments: [] as { amount: number }[], ...over });
  const fields = (o: object, t?: object) => compareQuickBooks(ours(o), t && { TotalAmt: 100, Balance: 100, ...t }).map((d) => d.field);
  assert.deepEqual(fields({}, {}), []);
  assert.deepEqual(fields({}), ["Not in QuickBooks"]);
  assert.deepEqual([fields({ status: "draft" }), fields({ status: "void" })], [[], []]);
  assert.deepEqual(fields({}, { Balance: 40 }), ["Paid"]);
  assert.deepEqual(fields({ status: "paid" }, { TotalAmt: 100.04, Balance: 0 }), ["Total"], "both paid in full");
  assert.deepEqual(fields({}, { TotalAmt: 0, Balance: 0, PrivateNote: "Voided" }), ["Status"]);
  assert.deepEqual(fields({ status: "void" }, { TotalAmt: 0, Balance: 0, PrivateNote: "Voided" }), []);
  assert.deepEqual(fields({ status: "void" }, {}), ["Status"]);
});

test("how a recurring job repeats", () => {
  const schedule = (calendarRule: string | null, over = {}) =>
    mapSchedule({
      jobType: "RECURRING",
      visitSchedule: {
        startDate: "2026-12-08T05:00:00Z", startTime: "2026-12-31T13:30:00Z", endDate: "2026-12-24T04:59:59Z", endTime: "2026-12-31T22:00:00Z",
        recurrenceSchedule: calendarRule === null ? null : { calendarRule }, ...over,
      },
    });
  const base = { start: "2026-12-08", last: "2026-12-23", times: { start: "08:30", end: "17:00" } };
  assert.deepEqual(schedule("FREQ=DAILY"), { ...base, repeat: { every: 1, unit: "day", weekdays: [] } });
  assert.deepEqual(schedule("FREQ=WEEKLY;INTERVAL=2;BYDAY=FR,MO"), { ...base, repeat: { every: 2, unit: "week", weekdays: [1, 5] } });
  assert.deepEqual(schedule("FREQ=MONTHLY;BYMONTHDAY=8")?.repeat, { every: 1, unit: "month", weekdays: [] });
  assert.deepEqual(schedule(null), { ...base, repeat: null });
  assert.equal(schedule("FREQ=DAILY", { startTime: null, endTime: null })?.times, null);
  // Ones we can't follow.
  assert.equal(schedule("FREQ=MONTHLY;BYDAY=2TU"), null);
  assert.equal(schedule("FREQ=MONTHLY;BYMONTHDAY=15"), null);
  assert.equal(schedule("FREQ=HOURLY"), null);
  assert.equal(mapSchedule({ jobType: "ONE_OFF", visitSchedule: null }), null);
});
