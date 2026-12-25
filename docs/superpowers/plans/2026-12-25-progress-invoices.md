# Progress invoices: plan

**Spec:** `docs/superpowers/specs/2026-12-25-progress-invoices-design.md`

**How:** `payment_schedule_items` hold name, position and either a percent or an amount. An invoice points at its item;
an item is invoiced when it has a non-void invoice. Nothing calculated is stored. Invoice lines point at the job line
they bill, so what's left of each line is always known.

- [x] 1. Migration and schema: new table, two links, 4 decimals on invoice quantities
- [x] 2. `lib/payment-schedule.ts` (pure sums) with `lib/payment-schedule.test.ts` (`npx tsx --test lib/*.test.ts`)
- [x] 3. Settings: default split and payment name
- [x] 4. Actions: save/remove schedule, create a payment's invoice; void, delete, un-void and Complete Job follow the schedule
- [x] 5. Job page, New Invoice page, invoice line editing with 4 decimals
- [x] 6. Click-test in a local preview, full build, PR

## Review focus
- Totals add up to the cent for thirds, 100% taxable jobs, $ and % discounts
- Job price, tax or lines changed after the first invoice
- Double click on Create; two people editing the schedule
- Un-voiding an invoice after its share was billed elsewhere
- Job completed before, and after, the last payment is invoiced

## Progress log
- 25 Dec: built on `claude/progress-invoices`. 9 tests pass, including 4,000 random jobs that must add up to the cent.
- Found while testing: discount and tax rounding can make an exact share impossible, so a % payment can be a few cents off
  its share (Jobber's is too) and the last payment makes up for it. $ payments and the last one are always exact.
- Found while click-testing: a price raised after the first invoice made "0.5 x $20,000 = $10,750" on the last one. The
  catch-up is now its own line, "(price change on the part already invoiced)". Discount or removed-line changes get
  an "Adjustment for changes since earlier invoices" line.
- Click-tested locally: set up in % and $, wrong sum refused, remove, create (also a double click), send, price change,
  complete, archive, delete, void, un-void refused when its payment was invoiced again, New Invoice page, payment,
  settings, a job without a schedule, phone width.

## Checked in the QuickBooks sandbox (25 Dec 2026)
- Eight split invoices (50/50 with a 20% discount, thirds, and a job changed after its first invoice) match the app to the cent,
  including part quantities (1.5, 0.3333), $0 lines, the price-change line and a negative adjustment.
- **Found and fixed:** a taxed line removed after the first invoice was credited as untaxed, so QuickBooks would have
  reported too much sales tax ($111.38 instead of $99.00). Adjustments are now taxed like what they make up for, with a
  test for removed lines, price and discount changes. Only a changed tax rate still gives an untaxed line, "Tax difference
  on earlier invoices", because it is itself tax.
- **Stock:** QuickBooks takes each part's share off when that invoice is marked as sent (10 pumps at 50/50: 25, 20, 15),
  not when the parts are used. Voiding puts it back.
- Voiding one part leaves the others alone. A payment made in QuickBooks lands on the right part.
- Not checked: the live company, the automatic webhook (the payment was brought in with a sync), a changed tax rate in
  QuickBooks itself.
