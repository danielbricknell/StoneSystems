# Jobber comparison: 24 Dec 2026

Third comparison, after `2026-12-11-jobber-parity-checklist.md` and `2026-12-15-jobber-sidebar-comparison.md`.
It lists what is still different now that PRs #37 to #51 are merged. Decisions already made are respected
(see "Different on purpose").

- **Jobber:** Connor's live account, looked at only. Nothing was saved, sent or changed.
- **Stone Systems:** local preview of current `main` (6b16ce6) with test data, as admin. The live site was not checked.

## Gaps that affect how the team works today

| # | Gap | Seen in Jobber | Stone Systems now |
| --- | --- | --- | --- |
| 1 | **Progress invoices** | Jobs can have a payment schedule. A current large job is split 50/50 with the first invoice out; another was billed in 6 parts | One active invoice per job; creating another just opens the existing one until it is voided |
| 2 | **One visit for several people** | A visit can hold a whole crew (today's has two people) | Each person gets a separate visit, completed separately |
| 3 | **Instructions and files per visit** | Each return visit has its own instructions; work-order PDFs are attached to job notes | One set of instructions per job; notes are text only, files are in a separate list |
| 4 | **Emails to customers** | Visit reminders go out automatically (sent 22 and 23 Dec); quotes are emailed and show when viewed | Nothing is sent. "Mark as Sent" only changes the status. Invoices are to be sent from QuickBooks (decided); quotes and reminders have no route |
| 5 | **Time off and reminders on the schedule** | Vacation, quote reminders and invoice reminders are on the calendar | Only job visits |
| 6 | **Crews** | Charlotte, Raleigh and Sophia crews | Grouped by home office, so Sophia only works if it is added as an office |
| 7 | **Customer record** | Several main emails, payment terms per customer, tags, notes with files shared with quotes and jobs, Files and Communication tabs | One email, one due-days setting for everyone, one plain notes box |
| 8 | **Quote contents** | Introduction, contract/disclaimer (in use), client message, images, attachments, deposit, salesperson, signature | Title, lines, discount, tax, notes, expiry |

## Needed before switching

- **Moving the data.** No Jobber import was found in the code. Jobber lists 262 clients (leads and active), 283 quotes,
  638 jobs and 405 invoices. Settings can already continue Jobber's numbering.
- **Permission levels.** `docs/proposals/2026-12-18-team-permissions.md` still has four open questions for Connor and Daniel.

## Smaller gaps

- **Reports:** Jobber has about 25 (aged receivables, tax, productivity, salesperson and so on). We have the stock report and a timesheet export.
- **Activity feed and alerts:** who did what, plus a low-profit warning. We have neither, and no @mentions.
- **Field tools:** "On My Way" message, checklists, arrival windows, collecting a signature.
- **Requests:** no "needs approval", "overdue" or on-site assessment.
- **Home:** no receivables, upcoming jobs or revenue cards.
- **Login page:** the full sidebar shows while signed out.

## Already better than Jobber

- Week and month schedule keep the team down the left. Jobber's month view still has no team rows.
- Payments are built to sync both ways with QuickBooks, so invoices needn't be marked paid by hand.
- Stock on hand when adding items, and a stock report.
- My Visits works without signal.

## Matches Jobber

Home workflow cards, list pages with filters and figures, request to quote to job to invoice, visits, job costing with
labor per person, expenses with receipts, day/week timesheets, approvals, live timer, Settings behind the gear.

## Different on purpose

"Customers" not "Clients"; Inventory with QuickBooks item types; no card payments in the app; QuickBooks owns stock and
accounting. Left out: AI receptionist, pipeline, insights heat map, community. Later: customer hub, marketing, two-way texting.

## Suggested order

1. Progress invoices (1)
2. Visits with several people and their own instructions (2, 3)
3. Quote emails and visit reminders (4), once an email provider is chosen
4. Customer terms, emails and notes (7), then permissions
5. Jobber import, tested on a copy before the switch

## How it was checked, and what wasn't

Jobber: home, lists, one or two records of each type, new quote and job forms, schedule (day, month), timesheets, expenses,
pricebook, reports, marketing, messages and the settings menu. Stone Systems: every main page, the settings pages, and one or
two records of each type. Gaps 1 and 2 and the missing import were confirmed by reading the code, not by clicking.

Not checked: the live site, a real QuickBooks connection, a Field Tech login, phone apps, and Jobber's Payments and Manage Team pages.
