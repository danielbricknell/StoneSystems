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
| Invoices | Overview, filters, search | Same. Rows still open the job: there's no invoice page yet |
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

## Still different from Jobber

Needs a database change (next PR):

- Quote, job and invoice numbers; tax and discounts; invoice page with due date, balance and terms
- Payments and Expenses pages (with receipt photos)
- New Request entered by the office; turning a request into a quote
- Time without a job, and categories (driving, supplies, break); labour cost per person on jobs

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
