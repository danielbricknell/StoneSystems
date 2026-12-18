# Sidebar comparison with Jobber: 15 Dec 2026

Every sidebar tab in StoneSystems compared with the same tab in Jobber, and what was changed.
Jobber was only looked at, never changed. Builds on `2026-12-11-jobber-parity-checklist.md`; requirements
come from the 8 Dec Wispr Flow meeting (`docs/meetings/2026-12-08-custom-business-software-planning.md`).

Not seen in Jobber: the contents of its Schedule Day view (it hadn't finished loading), so our Day view
follows the meeting notes' description of it.

## Done in this change (no database change)

| Tab | What Jobber has that we lacked | Now |
| --- | --- | --- |
| Create | Create button at the top of the sidebar | Customer, Quote, Job |
| Home | Workflow lines open filtered lists; today's visits by state; alert for a timer left running | Same |
| Schedule | Day view, Today, filters, unscheduled list, drag to move or book | Same. Team stays down the left, grouped by depot, in day, week **and** month (Jobber drops it in week and month) |
| Customers | Figures, status filter, search, sorting; edit; work overview; schedule; balance | Same, plus edit/delete for properties and contacts |
| Requests | Overview, filters, search | Same |
| Quotes | Overview, filters; edit; change line items; Create Similar; status menu; print; delete | Same |
| Jobs | Late / Requires invoicing / Action required / Unscheduled; edit; visits that can be completed or changed; Create Similar; close/reopen; print; delete | Same |
| Invoices | Overview, filters, search | Same |
| Timesheets | Day and week for the whole team; add, edit and delete time; clock in for others | Same |
| Manage Team | Edit a person, deactivate | Same |
| Depots | (Not in Jobber) | Can be edited |
| Inventory | Services/Materials/Labor tabs | Not changed: tabs follow QuickBooks item types. No stock report or bundles yet |

Rules worth knowing:

- A customer with work, or a job with time, files, notes or an invoice, can't be deleted (a job can be closed).
- Changing approved time sets it back to pending. People can change their own time until it's approved.
- Someone with upcoming visits or a running timer can't be deactivated.

New setting (Settings > Schedule): first day of the week, Day view hours, and the start time and length of a
visit booked by dragging.

## Done in the follow-up change (adds to the database)

| Area | Now |
| --- | --- |
| Numbers | Quotes, jobs and invoices are numbered and can be searched by number. Existing ones were numbered in the order they were created |
| Tax and discounts | On quotes, jobs and invoices. Discount comes off before tax; lines can be marked not taxable |
| Invoices | Own page: lines, issue and due date, terms, message, balance, payments, print, void. Can be made without converting a job first |
| Payments | Page listing every payment; part payments; an invoice turns paid when its balance reaches zero |
| Expenses | Page with receipt photos, linked to a job if wanted. Field Techs see only their own |
| Requests | Office can enter one; convert to a quote or a job |
| Timesheets | Time without a job, under a category (driving, supplies, break) |
| Job costing | Line item cost, labor and expenses against the job's price. Office only |

Rules worth knowing:

- No tax rates are set up, so totals don't change until someone adds one in Settings > Billing.
- Old invoices have no due date, so none turn past due by themselves. Old paid invoices stay paid; no payments were made up for them.
- One active invoice per job: void it to invoice again. Paid and void invoices are locked; only drafts can be deleted.
- Time under a category counts as worked hours but is never billable.
- Labor cost is copied to each time entry when it's logged, so a later pay change doesn't alter old jobs.

New settings: tax rates and the default, invoice terms and message, payment methods, next quote/job/invoice
numbers (Settings > Billing); time categories (Settings > Timesheets); labor cost per hour (each person in Manage Team).

## Still different from Jobber

Needs a decision or an outside account first:

- Two-way QuickBooks sync for customers and invoices (needs a sandbox connection to test)
- Emailing or texting customers (no email/text provider chosen); taking card payments (Stripe or QuickBooks)
- The extra role levels: senior field crew, crew lead, manager, custom

Left out on purpose (meeting notes): AI receptionist, pipeline, insights, community. Marketing and the
customer hub are for later.

## How it was tested

Local preview with its own local database and the server in UTC. As admin: created, edited and deleted
customers, properties, contacts, quotes, line items, jobs, visits and time entries; moved a visit and booked
a job by dragging; tried bad input (end before start, overlapping and future time, double clock-in). As a Field
Tech: no prices in the page, office pages and other people's time blocked, own visit and clock in/out work.
19 pages checked at 390 px and 1280 px for sideways scrolling.

Not tested: what Print or Save PDF produces, and dragging on a touch screen (phones open the job and use
its visit form instead).

Follow-up change: every new form and button clicked as admin, with bad input too (too large a payment, a tax
rate without a name, a next number already used). As a Field Tech: no prices or costs in the page, billing pages
blocked, only own expenses. 21 pages checked at 390 px and 1280 px. A backup with the new tables was restored
into an empty database and the numbering carried on correctly.

Not tested in the follow-up: printed invoices, a receipt photo from a real phone camera, and two people
recording a payment at the same moment (the local database allows one connection).
