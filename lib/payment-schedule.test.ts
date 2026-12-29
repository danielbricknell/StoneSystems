// Run: npx tsx --test lib/*.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { progressInvoice, scheduleProblem, scheduleState, shareOut, type BillableLine } from "./payment-schedule";
import { totalsFor, type Pricing } from "./totals";

const line = (id: string, quantity: number, unitPrice: number, taxable = true): BillableLine => ({
  id, inventoryItemId: null, description: id, quantity, unitPrice, taxable,
  lineTotal: Math.round(quantity * unitPrice * 100) / 100,
});
const pricing = (over: Partial<Pricing> = {}): Pricing => ({
  discountType: null, discountValue: null, taxName: "NC", taxRate: 7.25, ...over,
});
type Billed = Parameters<typeof progressInvoice>[0]["billed"];

/** Bills a job payment by payment, as the app does, and returns each invoice. */
function bill(jobs: { lines: BillableLine[]; pricing: Pricing }[], percents: number[], inDollars = false) {
  const earlier: Billed = [];
  let billed = 0;
  return percents.map((_, i) => {
    const job = jobs[Math.min(i, jobs.length - 1)]!;
    const jobTotal = totalsFor(job.lines, job.pricing).total;
    const remaining = Math.round((jobTotal - billed) * 100) / 100;
    const target = shareOut(remaining, percents.slice(i).map((percent) => ({ percent, amount: null })))[0]!;
    const exact = inDollars || i === percents.length - 1;
    const made = progressInvoice({ ...job, billed: earlier, target, remaining, exact });
    const totals = totalsFor(made.lines, { ...job.pricing, ...made });
    const difference = Math.round(Math.abs(totals.total - target) * 100);
    assert.ok(difference <= (exact ? 0 : 5), `${totals.total} instead of ${target}`);
    earlier.push({ ...job.pricing, discountType: made.discountType, discountValue: made.discountValue, lineItems: made.lines });
    billed = Math.round((billed + totals.total) * 100) / 100;
    return { ...made, totals, jobTotal, billed, jobTax: totalsFor(job.lines, job.pricing).tax };
  });
}

test("a 50/50 split halves every quantity and adds up to the job", () => {
  const lines = [line("a", 4, 3995), line("b", 3, 2295), line("labor", 1, 18500, false)];
  const [first, second] = bill([{ lines, pricing: pricing({ discountType: "percent", discountValue: 20, taxRate: 8.25 }) }], [50, 50]);
  assert.deepEqual(first!.lines.map((l) => l.quantity), [2, 1.5, 0.5]);
  assert.deepEqual(first!.lines.map((l) => l.lineTotal), [7990, 3442.5, 9250]);
  assert.equal(second!.billed, second!.jobTotal);
});

test("thirds of one item keep 4 decimals", () => {
  const made = bill([{ lines: [line("a", 1, 100)], pricing: pricing({ taxRate: null }) }], [33.33, 33.33, 33.34]);
  assert.deepEqual(made.map((m) => m.lines[0]!.quantity), [0.3333, 0.3333, 0.3334]);
  assert.deepEqual(made.map((m) => m.totals.total), [33.33, 33.33, 33.34]);
});

test("random jobs always add up to the cent", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 4000; i++) {
    const lines = Array.from({ length: 1 + random(6) }, (_, n) =>
      line(String(n), 1 + random(400) / 4, 1 + random(90000) / 100, random(4) > 0),
    );
    const subtotal = totalsFor(lines, pricing({ taxRate: 0 })).total;
    const kind = random(3);
    const job = {
      lines,
      pricing: pricing({
        ...[{ taxRate: 0 }, { taxRate: 7.25 }, { taxRate: 8.25, taxParts: [2, 1, 0.5, 4.75] }][random(3)],
        ...(kind === 1 ? { discountType: "percent" as const, discountValue: 1 + random(60) } : {}),
        ...(kind === 2 ? { discountType: "amount" as const, discountValue: Math.round(subtotal * random(50)) / 100 } : {}),
      }),
    };
    const made = bill([job], [[50, 50], [33.33, 33.33, 33.34], [10, 20, 30, 40], [100]][random(4)]!, random(2) === 0);
    assert.equal(made.at(-1)!.billed, made.at(-1)!.jobTotal);
    assert.ok(!made.some((m) => m.lines.some((l) => /^(Adjustment|Tax diff)/.test(l.description))), "no adjustment without a change");
  }
});

test("a line added after the first invoice is billed in full on the last", () => {
  const before = [line("a", 1, 100, false)];
  const after = [...before, line("b", 1, 100, false)];
  const made = bill([{ lines: before, pricing: pricing() }, { lines: after, pricing: pricing() }], [50, 50]);
  assert.deepEqual(made[1]!.lines.map((l) => [l.description, l.quantity, l.lineTotal]), [["a", 0.5, 50], ["b", 1, 100]]);
});

test("a price change on the part already invoiced gets its own line", () => {
  const job = (price: number) => ({ lines: [line("a", 1, price, false)], pricing: pricing() });
  const made = bill([job(1000), job(1600)], [50, 25, 25]);
  const shown = made.map((m) => m.lines.map((l) => [l.quantity, l.unitPrice, l.lineTotal]));
  assert.deepEqual(shown, [[[0.5, 1000, 500]], [[0.25, 1600, 400], [1, 150, 150]], [[0.25, 1600, 400], [1, 150, 150]]]);
});

test("quantity times price is right on every line, whatever the split", () => {
  for (const percents of [[33.33, 33.33, 33.34], [17, 41, 42]]) {
    for (const made of bill([{ lines: [line("a", 1, 18500), line("b", 7, 3995.5)], pricing: pricing() }], percents)) {
      assert.equal(made.lines.length, 2);
      for (const l of made.lines) assert.ok(Math.abs(l.quantity * l.unitPrice - l.lineTotal) < 2);
    }
  }
});

test("a price with part of a cent isn't mistaken for a price change", () => {
  for (const percents of [[50, 50], [33.33, 33.33, 33.34]]) {
    const made = bill([{ lines: [line("wire", 20000, 0.4125)], pricing: pricing() }], percents);
    assert.ok(made.every((m) => m.lines[0]!.unitPrice === 0.4125 && !m.lines.some((l) => l.isCatchUp)));
    assert.equal(made.at(-1)!.billed, made.at(-1)!.jobTotal);
  }
});

test("a tax or discount change, or a removed line, is made up on the last invoice", () => {
  const lines = [line("a", 1, 1000), line("b", 1, 500)];
  for (const later of [
    { lines, pricing: pricing({ taxRate: 8.25 }) },
    { lines, pricing: pricing({ discountType: "percent", discountValue: 10 }) },
    { lines: [lines[0]!], pricing: pricing() },
  ]) {
    const made = bill([{ lines, pricing: pricing() }, later], [50, 50]);
    assert.equal(made[1]!.billed, made[1]!.jobTotal);
  }
});

test("the sales tax on all invoices together is right after a change", () => {
  const lines = [line("a", 1, 1000), line("b", 1, 300), line("labor", 1, 500, false)];
  const start = { lines, pricing: pricing() };
  const changes = {
    removedTaxed: { lines: [lines[0]!, lines[2]!], pricing: pricing() },
    removedUntaxed: { lines: lines.slice(0, 2), pricing: pricing() },
    price: { lines: [line("a", 1, 1200), ...lines.slice(1)], pricing: pricing() },
    percentOff: { lines, pricing: pricing({ discountType: "percent", discountValue: 10 }) },
    amountOff: { lines, pricing: pricing({ discountType: "amount", discountValue: 250 }) },
    removedAndOff: { lines: [lines[0]!, lines[2]!], pricing: pricing({ discountType: "percent", discountValue: 10 }) },
  };
  for (const [name, later] of Object.entries(changes)) {
    for (const percents of [[50, 50], [25, 25, 50], [33.33, 33.33, 33.34]]) {
      const made = bill([start, later], percents);
      const tax = made.reduce((sum, m) => sum + m.totals.tax, 0);
      assert.ok(Math.abs(tax - made.at(-1)!.jobTax) < 0.055, `${name}: ${tax} for ${made.at(-1)!.jobTax}`);
      assert.equal(made.at(-1)!.billed, made.at(-1)!.jobTotal);
    }
  }
});

test("where the billing stands", () => {
  const invoice = (status: string, total: number, paid = 0) => ({
    status, total, dueDate: null, payments: paid ? [{ amount: paid }] : [],
  });
  const paid = invoice("paid", 300, 300);
  const sent = invoice("sent", 200, 50);
  const draft = invoice("draft", 100);
  const items = [paid, sent, draft, invoice("void", 400)].map((inv, i) => ({
    id: String(i), name: `Payment ${i + 1}`, percent: 25, amount: null, invoices: [inv],
  }));
  const state = scheduleState(1000, items, items.flatMap((i) => i.invoices));
  assert.deepEqual(
    [state.paid, state.awaiting, state.draft, state.remaining, state.openCount], [350, 150, 100, 400, 1]);
  assert.deepEqual([state.rows[3]!.invoice, state.rows[3]!.total, state.rows[3]!.percent], [null, 400, 40]);
});

test("a schedule has to add up to what's left", () => {
  const two = (a: number, b: number) => [a, b].map((value) => ({ id: null, name: "Payment", value }));
  assert.equal(scheduleProblem({ splitBy: "percent", payments: two(50, 50) }, 1000, 0), null);
  assert.equal(scheduleProblem({ splitBy: "amount", payments: two(100, 400) }, 1000, 500), null);
  assert.match(scheduleProblem({ splitBy: "percent", payments: two(50, 40) }, 1000, 0)!, /90%.*100%/);
  assert.match(scheduleProblem({ splitBy: "percent", payments: two(0, 100) }, 1000, 0)!, /above zero/);
  assert.match(scheduleProblem({ splitBy: "amount", payments: two(NaN, 100) }, 1000, 0)!, /above zero/);
});

test("a discount that comes off the untaxed lines first still adds up over the invoices", () => {
  const over = { taxRate: 8.25, taxParts: [2, 1, 0.5, 4.75] };
  const lines = [line("cameras", 50, 445), line("install", 1, 18_500, false), line("wire", 750, 1.5)];
  for (const discount of [{ discountType: "percent" as const, discountValue: 20 }, { discountType: "percent" as const, discountValue: 60 }, { discountType: "amount" as const, discountValue: 19_999.99 }]) {
    const job = { lines, pricing: pricing({ ...over, ...discount }) };
    const total = totalsFor(job.lines, job.pricing).total;
    for (const split of [[50, 50], [30, 30, 40], [17, 17, 17, 17, 17, 15]]) {
      const sum = bill([job], split).reduce((a, invoice) => a + Math.round(invoice.totals.total * 100), 0);
      assert.equal(sum, Math.round(total * 100));
    }
    // The job gets another line and a bigger discount after the first invoice.
    const changed = { lines: [...lines, line("extra", 1, 2500), line("labour", 3, 95, false)], pricing: pricing({ ...over, ...discount, discountValue: discount.discountValue + 5 }) };
    const sum = bill([job, changed], [50, 50]).reduce((a, invoice) => a + Math.round(invoice.totals.total * 100), 0);
    assert.equal(sum, Math.round(totalsFor(changed.lines, changed.pricing).total * 100));
  }
});

test("the sales tax is right when a discount bigger than the untaxed lines changes the plan", () => {
  const lines = [line("a", 1, 1000), line("labor", 1, 500, false)];
  const off = (discountValue: number) => ({ lines, pricing: pricing({ taxRate: 10, discountType: "amount", discountValue }) });
  for (const [first, later] of [[300, 800], [800, 300], [0, 1200], [700, 500]] as const) {
    const made = bill([off(first), off(later)], [50, 50]);
    const tax = made.reduce((sum, m) => sum + m.totals.tax, 0);
    assert.equal(made.at(-1)!.billed, made.at(-1)!.jobTotal);
    assert.ok(Math.abs(tax - made.at(-1)!.jobTax) < 0.055, `${first} to ${later}: ${tax} for ${made.at(-1)!.jobTax}`);
    assert.ok(!made[1]!.lines.some((l) => /^Tax diff/.test(l.description)));
  }
});
