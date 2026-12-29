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
- [x] Read the real field names from Jobber once connected, and log what isn't available.
- [x] `lib/testing/map.ts` and `copy.ts`: team, customers, properties, requests, quotes, jobs, visits. Tests: copied twice
      gives the same rows; stopped and continued; the five review points.
- [x] `lib/testing/compare.ts` and `findings.ts`: quote and job totals (both discount rules), visits. Tests with #790's
      amounts and the status rules.
- [x] Testing page under Offices and in More on phones, admins only; row page; notes; report a problem; settings.
- [x] Daily copy from the existing nightly job (no new schedule, so no Vercel plan question).
- [x] Real copy into a local database; 20 records checked by eye against Jobber; click test; build; PR. (PR waits for Connor to hear about the migration.)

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
- **2026-12-29** Copy, comparison and full Testing page built. A whole copy takes about 3 minutes: 31 team members, 264
  customers, 506 properties, 37 requests, 283 quotes, 642 jobs, 2,254 visits. Copying again doubled nothing. 28 records
  checked against Jobber through its own connector: all match. 19 tests; `copy.test.ts` needs its own empty database
  (`TEST_DATABASE_URL`) and is skipped without it.
- **What the first comparison found** (109 differences; 102 are the two known tax rules). Gaps to build, each its own change:
  - Quotes with optional lines: Jobber leaves out the ones not chosen, we count them (3 open or converted quotes).
  - Visits without a date (2). Prices with more than 2 decimals (1 job). A recurring job without visits shows Late (1).
- **Not in Jobber's API:** a job's discount (worked out from its total), the tax parts used on older records (worked out
  from the property's rate, or others with the same tax).
- **Choices made:** nothing is deleted when a record is deleted in Jobber, it's listed; job lines are updated in place
  because invoices point at them; settings are on the Testing page itself so it all goes in one PR. The daily copy runs in
  35-second parts that call each other, started by the QuickBooks keep-alive; opening the page also starts or continues it.
- **2026-12-29** The four gaps are built, in two stacked branches on `claude/testing-page`. After copying again nothing is
  left to act on: 102 explained tax differences, 0 records that can't be copied.
  - `claude/optional-quote-lines`: "Mark as optional" on a quote line, and "Include in the total" (Jobber's
    `recommended`, which also means chosen). Only included lines count and go to the job. Prices and costs of one keep 4
    decimals, also in the catalog. Copied or converted lines keep their order.
  - `claude/unscheduled-visits`: "Schedule later" on a visit; it waits under Unscheduled on the Schedule and can be
    dragged on and back off. A job past its dates that never had a visit is "Active", as in Jobber, not "Late".
  - **Our choice, not checked in Jobber:** an unscheduled visit dropped in someone's row keeps its team and adds that
    person. A finished visit can't be dragged back off.
  - Undated visits aren't in My Visits, which goes by date.
- When what the copy saves changes, raise `RULES` in `lib/testing/copy.ts` so everything is saved again.
