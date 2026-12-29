# Jobber copy and Testing page: plan and log

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Copy Jobber into Stone Systems and list errors and differences on a Testing page.

**Spec:** `docs/superpowers/specs/2026-12-29-jobber-copy-design.md`

**Architecture:** One read-only Jobber client, a resumable copy into the normal tables plus link rows, and pure comparing
functions that run the app's own calculations. New code in `lib/testing/`, `app/testing/`, `app/api/testing/`; hooks in
existing files marked `// TESTING`; tables named `testing_...`. No new packages.

## Constraints
Nothing sent to Jobber or the real QuickBooks. Migration only adds; flag it before pushing. Eastern time. No real customer
details in tests, docs or PRs. Click-test, full build before each push, merge only on Connor's say-so.

## Review focus
1. A copy that stops halfway: nothing doubled, removed or marked fixed.
2. A Jobber email that belongs to an existing user: role and password untouched.
3. A Jobber number already used by a test record: the test record moves, nothing is lost.
4. All-day visits and clock changes: right Eastern day.
5. Editing, retrying or linking a copied invoice's customer: nothing is sent to QuickBooks.

## PR 1: connection, copy and page
- [x] Tables: connections, links (Jobber id to ours, with Jobber's answers), runs, findings, notes.
- [x] `lib/testing/jobber.ts`: `jobberRead(query)`. Tests: any change request is refused before a request is made; one
      token refresh at a time. Connect and disconnect on the Testing page.
- [ ] Read the real field names from Jobber once connected, and log what isn't available.
- [ ] `lib/testing/map.ts` and `copy.ts`: team, customers, properties, requests, quotes, jobs, visits. Tests: copied twice
      gives the same rows; stopped and continued; the five review points.
- [ ] `lib/testing/compare.ts` and `findings.ts`: quote and job totals (both discount rules), visits. Tests with #790's
      amounts and the status rules.
- [ ] Testing page under Offices and in More on phones, admins only; row page; notes; report a problem; settings.
- [ ] Daily copy from the existing nightly job (no new schedule, so no Vercel plan question).
- [ ] Real copy into a local database; 20 records checked by eye against Jobber; click test; build; PR.

## PR 2: invoices, hours, expenses
- [ ] Copy and compare. Copied invoices blocked from QuickBooks, with a test for `pushInvoice`, `linkCustomer` and
      `pushPayment`.

## PR 3: real QuickBooks, read only
- [ ] Second connection that can only fetch, invoices matched by number, payments through the app's own code.
- [ ] Paid, balance and status compared; "Waiting to be marked in Jobber".

## Log
- **2026-12-29** First version had a separate test site; Connor asked for one page in the site as it is. Rewritten.
- **2026-12-29** Tax differences explained from Jobber's help page and five real records (see the spec).
- **2026-12-29** Private Jobber app created (Developer Center, Connor's account), read permission only: clients, requests,
  quotes, jobs, scheduled items, invoices, users, expenses, timesheets. "Tax Rates" is left off because Jobber only offers
  it with write access; rates are worked out from each record's tax. Keys are in `.env.local`, not in git.
  **Before going live:** add `JOBBER_CLIENT_ID`, `JOBBER_CLIENT_SECRET` and `JOBBER_REDIRECT_URI`
  (`https://stone-systems.vercel.app/api/testing/jobber/callback`) in Vercel.
- **2026-12-29** Built the tables, read-only client (3 tests), Testing page with Connect and Disconnect, sidebar item.
  Still to test: two token refreshes at once.
