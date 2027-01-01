# Reports: Stone Systems against Jobber (December 31, 2026)

Jobber's Reports pages were read in Connor's account (looked at only) and in its help articles. Ours are in `lib/reports/`:
`figures.ts` has the sums, `reports.ts` what's in each report, and the page and the CSV share both.

## Built

Projected income, Transaction list, Invoices, Taxation, Aged receivables, Bad debt, Customer balance summary, Team productivity,
Timesheets and Expenses. The Stock report is linked from the same page. They need the "view financials" permission.

## Jobber's rules, as found there

- Ranges start as "Last 30 days", counting back 30 days from today.
- Aged receivables: less than 30, 30 to 60, 60 to 90 and more than 90 days past the due date. Exactly 60 counts as "60 to 90" here; Jobber doesn't say.
- Transaction list: an invoice counts up, a payment counts down. The accrual tax report goes by the issued date.
- Client balance summary: "Invoiced" includes voided invoices and leaves out drafts. Checked on two clients: the difference between
  Invoiced, Paid and Balance was exactly their voided invoices.
- Invoices report: goes by the created date and leaves out voided ones, unless you choose otherwise.
- Team productivity: a one-off job counts in the period of its last visit, a recurring one billed per visit counts each visit.
  Revenue is before tax, shared by tracked time, or equally when nobody tracked any.

## Different from Jobber

- **Taxation** lists each tax rate whole (for example Wake County 7.25%). Jobber splits it into state, county and district. We store the
  parts of a rate but not their names; naming them needs a database change and a change to the copy.
- Time here is on a job, not on a visit, so for a recurring job it's the time tracked on the visit's days.
- No postal code or tip columns, no column picker and no Growth or Cumulative charts. Customer balances have no date range, payment time,
  last contacted or card on file.
- Transaction list: no deposits, as we don't have them.
- Extra: invoice number on the Transaction list, customer and vendor on Expenses.

## To compare once it's live

The local database has no Jobber data, so the totals still have to be compared on the live site, right after a copy. Jobber's figures of
December 31 aren't here, as this repository is public. Team productivity is the least certain: how Jobber shares revenue between people
couldn't be fully confirmed.

## Not built yet

Visits, One-off jobs, Recurring jobs, Requests, Quotes, Salesperson performance, Products & Services, Clients, Lead source, Client
contact info, Property list, Client re-engagement and Delete log. Checklists, Waypoints and Client communications need features we don't have.
