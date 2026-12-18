# Billing, expenses, time categories and labor cost

Branch `claude/billing-expenses-time-costs`. Follows PR #36; scope is the "Needs a database change" list in
`docs/testing/2026-12-15-jobber-sidebar-comparison.md`.

**Contains a migration. Don't push until Connor says so.**

## Progress

- [x] Migration `20261215180000_add_billing_expenses_time_costs` (only adds). Applied to the local DB, no drift.
- [x] Shared code: totals, invoice balance/status, settings
- [x] Quotes and jobs: numbers, discount, tax, unit cost, job costing
- [x] Invoice page, New Invoice, payments, Payments page
- [x] Expenses page with receipts, on the job page too
- [x] New Request, convert request to quote
- [x] Time categories, labor cost
- [x] Settings pages
- [x] Click-tests, full build, docs

Waiting on: Connor's OK to push (migration), then a PR, then a separate OK to merge.

## Decisions

- Old invoices get no due date (none was recorded), so none turn "past due" by themselves.
- Old invoices marked paid stay paid with a zero balance; no payment records are made up for them.
- No tax rates are set up: until someone adds them in Settings, totals are as before.
- Time under a category counts as worked hours but is never billable.
- Discount comes off before tax, spread evenly over the lines (as Jobber does).
