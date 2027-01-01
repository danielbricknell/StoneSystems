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
- [x] Copy and compare. Copied invoices blocked from QuickBooks, with a test for `pushInvoice`, `linkCustomer` and
      `pushPayment`.

## PR 3: real QuickBooks, read only
- [x] Second connection that can only fetch, invoices matched by number, payments through the app's own code.
- [x] Total, paid and void compared; "Paid in QuickBooks. Waiting to be marked in Jobber."
- [ ] Live keys and connection (Connor): `QBO_LIVE_CLIENT_ID`, `QBO_LIVE_CLIENT_SECRET` (the Intuit app's production keys) and `QBO_LIVE_REDIRECT_URI`
      (`https://stone-systems.vercel.app/api/testing/quickbooks/callback`) in Vercel, the same address on the Intuit app, then Connect on the Testing page.
      - 2027-01-01: Intuit app settings filled in and saved (logo; web addresses on `/settings/quickbooks`; company website for the
        terms and privacy links, which Intuit's help article allows for a private app; United States only; no regulated industries).
        Questionnaire (Compliance) opened but not answered or submitted: Connor has to confirm the answers first. Redirect URIs on
        the Intuit app unlock only after it's approved. True today: endpoints are fixed in code (no discovery document),
        `intuit_tid` isn't recorded, no multi-factor sign-in, no captcha.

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
- **Choices made:** nothing is deleted when a record is deleted in Jobber, it's listed (changed 2026-12-31, see below); job lines are updated in place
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
- **2026-12-29** Live site connected and copied (102 explained tax differences, nothing else). One Jobber app allows one connection per account:
  connecting a local copy with the same keys breaks the live one. A local test with real data needs a second Jobber app.
- **2026-12-29** Test data from before the copy deleted on the live site: the test customer with its property, job, visit, note and four
  time entries, then the 23 QuickBooks sandbox items in Settings → Danger Zone.
- **2026-12-29** PR 2 built: invoices with payments, hours and expenses. 31 tests, plus a whole copy into the local database with a stand-in for
  Jobber (30 made-up invoices). **Not tried with real Jobber invoices yet**; the field names were checked against Jobber's own list.
  - An invoice for several jobs, or none, or with a number that's already taken, is listed as "Can't be copied".
  - Jobber gives no payment method, so copied payments say "Other". Only payments, deposits and refunds are taken over.
  - Paid once payments cover our total or Jobber's, whichever is lower, so a tax cent doesn't leave it owed.
  - An hour that's still being timed is copied once it's stopped.
  - A review found, and tests now cover: falling due in Jobber no longer saves an invoice over changes made here; a deleted invoice gives up its
    number; the copy never moves the next number in Settings back. Deleting a payment keeps an invoice paid when the others cover it.
  - Left for later: a payment schedule made here on a copied job hides invoices Jobber adds afterwards; a copied draft without an issue
    date loses its due date when marked as sent (Jobber has no drafts now); time approved only here needs approving again after a
    change to it in Jobber; two invoices that swap numbers in Jobber.
- **2026-12-29** PR 2 live and copied: 381 of 407 invoices, 351 payments, 1 expense and the hours. Not copied: 25 invoices without a job and one
  for two jobs. 72 invoices had a tax that differs from our rule. One invoice is paid in Jobber but still shows an amount owed there (told Connor).
- **2026-12-29** Connor decided: an invoice can be for no job or several, as in Jobber, and copied invoices keep Jobber's exact tax. Built in
  `claude/invoices-without-jobs`. Invoices made here still use our tax rule; so do copied quotes and jobs.
  - An invoice has its own customer and property now, and a list of jobs. `invoices.tax_amount` is the tax as billed; changing a line, the
    discount or the tax on the invoice clears it and works the tax out again.
  - Jobs invoiced together must have the same customer, and one tax rate and discount must give the same total as the jobs apart;
    otherwise they're refused. A job billed in parts keeps its own invoice.
  - A review found, and it's fixed: older backups couldn't be restored after this change (tried with an old-style backup: 42 of 42 invoices right);
    jobs with different discounts could be taxed wrongly together; an invoice didn't follow when its job's property was corrected.
  - Jobs that are closed but never billed aren't offered under New Invoice (hundreds are copied); Create Invoice on the job itself still works.
  - `invoices.job_id` is no longer used but still in the database, so the old version can show invoices during the deploy. **Remove it in a later migration.**
  - Between the database change and the new version going live (a few minutes), the old version can't create invoices. Don't roll back to
    it in Vercel afterwards: it can't open invoices made by the new one.
- **2026-12-29** Invoices without a job live and copied: all 408 invoices are in, and the 72 tax rows are fixed. Left: three totals that don't
  add up in Jobber itself, #2328 (paid in Jobber, still shows an amount owed there) and one visit that was Late there and Today here.
- **2026-12-29** Connor: visits late as in Jobber, and no different totals in future. Built in `claude/match-jobber-totals` (rules in the spec, under Tax).
  - A visit is late once its end time has passed; its job only from the next day.
  - The live site had no tax rates, so new work would have had no tax. The next copy brings Jobber's rates and each property's rate.
  - `RULES` is 3, so the next copy saves everything again.
  - A rate in parts can skip a cent, so the last part payment sometimes can't reach what's left. Then its tax is set to make it fit (`tax_amount`).
  - A review found, and it's fixed: a big discount given after the first part payment could put the wrong sales tax on the last one; saving the tax rates
    could remove rates that properties use; Home left out the parts of a rate; "Create Invoice ($…)" on a job showed the job's total, not the invoice's.
  - **Our choice, not checked in Jobber:** a draft quote, or a job without an invoice, gets the new property's tax when its property changes, unless
    another tax was chosen on it.
  - Work made in the app before this change (none on the live site) would get a new price on quotes and jobs with a discount.
  - Left for later: saving a line on a part invoice whose tax was set can leave a few cents unbilled; the Testing page can briefly list a visit that
    ends while a copy runs; more than 4 decimals in a part of a rate drops the parts.
- **2026-12-29** Matching totals live (#66) and copied from the real Jobber at 4:11 PM. All job tax differences and all but one quote's are fixed.
  - New (2): invoice #2328 (paid in Jobber, still shows an amount owed there) and quote #1280 (tax a cent apart, September 2025).
  - Explained (3): #2042, #2048 and #2061, which don't add up in Jobber itself. The visit that was Late there and Today here is gone.
  - 24 tax rates came over. None is the default, which fits: 181 of 187 quotes and jobs at a property without a rate have no tax in Jobber.
- **2026-12-29** Connor: fix #2328 here, not in Jobber. Jobber can mark an invoice as paid without a payment, and then still shows the amount. The
  copy ignored that mark. It now follows it: the invoice is Paid here, nothing owed, with no payment made up. `RULES` is 4. Built in `claude/follow-marked-as-paid`.
- **2026-12-29** #2328 is Paid on the live site (#68, copied at 4:27 PM).
- **2026-12-29** Connor: quote #1280 and invoices #2042, #2048 and #2061 must match Jobber exactly. Built in `claude/exact-jobber-totals`: a copied
  record keeps Jobber's tax or total where ours comes out different (see the spec, under Tax). `RULES` is 5. A record is also saved again when
  only its tax or total changed in Jobber; before, that was missed. Tried on the real quotes and jobs locally: 283 of 283 and 642 of 642 equal.
- **2026-12-30** Exact totals live (#69), copied at 4:48 PM on Dec 29: #1280, #2042, #2048 and #2061 equal Jobber. Testing page: New 0, Explained 0,
  Can't be copied 0, Fixed 207.
- **2026-12-30** The daily copy skipped a night because of a manual copy less than 20 hours before. Connor: run it around 4 AM anyway. It's now due
  when there has been no copy since the last 4 AM Eastern. Built in `claude/daily-copy-at-4am`.
- **2026-12-30** The 4 AM copy is live (#70). First run by itself expected Dec 31.
- **2026-12-30** Reading the real QuickBooks built in `claude/real-quickbooks-read-only`. It's read at the end of each copy.
  - One way in: a GET with a SELECT (`lib/testing/quickbooks.ts`). Intuit has no read-only permission, so our code is what guarantees it; tested.
  - A payment in QuickBooks that Jobber doesn't have comes here only if the invoice's number and total match and Jobber's payments all fit. If
    Jobber gets it later, Jobber's takes its place, so it's never counted twice.
  - If QuickBooks doesn't answer, the copy of Jobber still finishes and the list of QuickBooks differences stays as it was.
  - Found on the way, also in the app's own payment sync: QuickBooks sends only the number of a payment method, so every payment came in as "Other".
    Its name is now looked up. Card brands (Visa, ...) aren't in our list of methods and still become "Other".
  - Invoices that are only in QuickBooks aren't listed.
- **2026-12-30** #71 is live. Connor: the same payment methods as Jobber. Jobber has no card brands, only "Credit card"; it also has Cash App, PayPal,
  Venmo and Zelle, now in our default list. A Visa or MasterCard payment from QuickBooks becomes "Credit card". Built in `claude/payment-methods-like-jobber`.

## December 30: lists

Every option list was checked against Jobber: `docs/testing/2026-12-30-jobber-lists.md` (what changed, what is still open).

- **2026-12-30** The lists are live (#73). Connor: go ahead with assessments and recurring jobs. Assessments built in `claude/assessments`; recurring
  jobs come next, in their own pull request. The copy asks Jobber who is on an assessment; that field couldn't be checked in advance, so if Jobber
  doesn't have it the copy goes on without it and lists the problem on the Testing page.
- **2026-12-31** Assessments are live (#74). The 4 AM copy started by itself but stopped after 4 parts, at the visits: each part calls the next, and
  Vercel seems to cut such a chain off (no error is recorded; its Functions page shows exactly 4 runs). Parts now last up to 220 seconds
  instead of 35, so one or two are enough, and a refused call is logged. Built in `claude/finish-daily-copy`. Check on Jan 1 that it finished.
- **2026-12-31** What's deleted in Jobber is now deleted here too (Connor's decision), in `lib/testing/remove.ts`. Only copied
  records, only after a copy that read everything, and only once Jobber answers for that one record that it's gone. It stays,
  listed with the reason, when something made here is on it (notes, files, a payment recorded here, a receipt, a contact)
  or Jobber's answer isn't clear. Team members are never deleted. The deletion is on the Testing page under Fixed.
  **Checked on the live site the same day:** the first copy after merging deleted the 3 hours entries and 2 visits that were
  waiting, and job #781's status then matched. Jobber differences left: none.
- **2026-12-31** Billing of recurring jobs built in `claude/recurring-billing` (Connor: yes); see the lists document. The copy now also asks
  Jobber for `invoiceSchedule` on jobs and `invoice` on visits. If Jobber refuses either field the copy goes on without it and says so on
  the Testing page. After merging: run a copy and check that page.
  **Checked on the live site the same day (#78 is live):** Jobber gave both new fields. All 13 recurring jobs have their billing (month end or once
  closed, all visit based), are Archived as in Jobber, and have the invoiced visits Jobber gives. The copy also deleted job #756 and invoice #2399,
  which are gone from Jobber. Jobber differences left: none.
  - "Each visit" of job #657 is $210.96 less than its invoice #2368 from October. Not a mistake: Jobber's invoices up to #2390 take a discount off the
    untaxed lines first, those from December (#2397, #2403) share it. New invoices here follow the rule from December.
- **2026-12-31** Time on assessments built in `claude/assessment-time` (Connor: yes); see the lists document. A time entry now has a `requestId`
  beside `jobId` and `category`: always one of the three. The copy asks Jobber what each timer was for (`targetItem`). That it can be an
  assessment isn't in the public documentation, so if Jobber refuses the question the copy goes on without it, those hours arrive as General
  as before, and the Testing page says so. After merging: run a copy and check that page.
  **Checked on the live site on January 1 (#80 is live):** Jobber answers the question. 10 of the 17 requests with an assessment now have their hours
  under Labor (one entry each, 22h 48m together) instead of under General. Jobber differences left: none.
- **2027-01-01** The 4 AM copy finished by itself at 4:11 AM, so the longer parts (#75) work.
- **2027-01-01** Payment terms built in `claude/payment-terms` (Connor: yes); see the lists document. The copy now asks Jobber for an invoice's
  `invoiceNet` (its number of days, which drafts have too). If Jobber refuses it, the copy goes on without it, works the terms out from
  the dates and says so on the Testing page. Jobber doesn't give the terms of a customer, so after each copy a customer gets those of their latest
  invoice, or none of their own when that's the default. Jobber's invoices are mostly Net 15 while our Settings may still say Net 30:
  set the default to Net 15 before the first copy after merging, then check the Testing page.
  Team permissions (#82) is live and merged into this branch; the terms of a customer show only to people who may see invoices.
  **Checked on the live site the same day (#83 is live):** the default was already Net 15. Jobber gives `invoiceNet`. 14 invoices compared, a draft among
  them: terms and due dates are the same as in Jobber, and customers on Net 30, Net 7 and due upon receipt got those as their own. Jobber differences
  left: none.
- **2027-01-01** Read the last two lists in Jobber: timers and a request's details; see the lists document. Built in `claude/timers-like-jobber`.
  Jobber left a break of 1h 24m on December 18 out of the day and the week, ours counted it. 7 copied entries are breaks.
  After merging: compare the week of December 13 in Timesheets with Jobber again, day by day.
  **Checked on the live site the same day (#86 is live):** every person and every day of that week is the same as in Jobber, and the list of timers is Jobber's.
- **2027-01-01** Does the team use payroll in Jobber? The hours, yes: all copied hours from January to November 2026 are approved except 20, those of December
  aren't yet. Pay periods, once: November 1-30 is approved, the half months since November 1 are "Ready to process". Nobody has additional pay in
  November, and breaks are unpaid. Jobber is removing its Approve timesheets and Confirm payroll tabs; both move to Pay period (hours, breaks and
  additional pay per person, one Approve pay period button). Our Approve time does the same per person, for any dates.
  Not built: a Pay period tab. We had one (#26), and it was replaced by Approve time on December 24 because the client asked for approval by person
  (`docs/superpowers/specs/2026-12-24-timesheets-by-person-design.md`). Only bring it back if the client wants it.
