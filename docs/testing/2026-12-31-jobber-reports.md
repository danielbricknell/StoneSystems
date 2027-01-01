# Reports: Stone Systems against Jobber (December 31, 2026)

Jobber's Reports pages were read in Connor's account (looked at only) and in its help articles. Ours are in `lib/reports/`:
`figures.ts` has the sums, `reports.ts` what's in each report, and the page and the CSV share both.

## Built

Projected income, Transaction list, Invoices, Taxation, Aged receivables, Bad debt, Customer balance summary, Team productivity,
Timesheets and Expenses. The Stock report is linked from the same page. Who sees which report follows from their permissions (`maySeeReport`).

## Jobber's rules, as found there

- Ranges start as "Last 30 days", counting back 30 days from today.
- Aged receivables: less than 30, 30 to 60, 60 to 90 and more than 90 days past the due date. Exactly 60 counts as "60 to 90" here; Jobber doesn't say.
- Transaction list: an invoice counts up, a payment counts down. The accrual tax report goes by the issued date.
- Client balance summary: "Invoiced" includes voided invoices and leaves out drafts. Checked on two clients: the difference between
  Invoiced, Paid and Balance was exactly their voided invoices.
- Invoices report: goes by the created date and leaves out voided ones, unless you choose otherwise.
- Projected income: an invoice due in exactly 7 days counts as "less than 7 days".
- Timesheets: the list and its total include breaks; the overview and Total hours don't. Hours are added up to the second.
- Team productivity (worked out from the figures on January 1, 2027, when all 14 people matched to the cent):
  - A one-off job's revenue, before tax and after discount, is divided equally over **all** its visits, including those without a date.
    A recurring job billed per visit counts in full for each visit. Visits in the date range count, done or not.
  - Each visit's share goes to the people on it, by the time they tracked **on that visit**, or equally when nobody did. Time put on the
    job by hand doesn't count for this. In Jobber's data, time on a visit carries the visit's title and time on only the job has none.
  - General time is only what's labeled General: not driving, the office, breaks or assessments.
  - Someone with only General time isn't listed.

## Different from Jobber

- **Taxation** lists each tax rate whole (for example Wake County 7.25%). Jobber splits it into state, county and district. We store the
  parts of a rate but not their names; naming them needs a database change and a change to the copy.
- Time here is on a job. `on_visit` says whether it was tracked on a visit: a timer is, time typed in isn't. Which visit follows from the day
  and the person.
- Cash tax report: Jobber rounds each part of a tax rate (state, county, district) by itself, so its tax can be a few cents off the tax on
  its own invoices. Ours is exactly the tax on the invoices.
- No postal code or tip columns, no column picker and no Growth or Cumulative charts. Customer balances have no date range, payment time,
  last contacted or card on file.
- Transaction list: no deposits, as we don't have them.
- Extra: invoice number on the Transaction list, customer and vendor on Expenses.

## Compared with Jobber (January 1, 2027, last 30 days)

The live site against Jobber, about half an hour after a copy. The figures themselves aren't here, as this repository is public.

| Report | Result |
| --- | --- |
| Aged receivables, Bad debt, Transaction list, Invoices, Customer balance summary, Expenses | Same |
| Projected income | Total the same; three invoices due in exactly 7 days were in the wrong group. Fixed |
| Timesheets | One break was counted in the overview, and seconds were rounded away. Fixed |
| Team productivity | Revenue, visits and General time followed other rules than Jobber's. Fixed |
| Taxation, cash | Same total; tax differs by 2 cents because of Jobber's rounding (see above) |
| Taxation, accrual | Total invoiced and total tax are the same; one rate's taxable amount and the non-taxable amount are 1 or 2 cents off, from the same rounding |

The fixes were checked by running the new reports on a backup of the night before.

## Not built yet

Visits, One-off jobs, Recurring jobs, Requests, Quotes, Salesperson performance, Products & Services, Clients, Lead source, Client
contact info, Property list, Client re-engagement and Delete log. Checklists, Waypoints and Client communications need features we don't have.
