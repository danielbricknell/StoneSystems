# Option lists: Stone Systems against Jobber (December 30, 2026)

Asked for by Connor: every option list has the same options as Jobber's. Jobber's come from its API (the exact statuses
and job types), its help pages, and what the copied records use. Jobber was signed out, so lists set up in the account
itself still have to be read there (see "Still to check").

## Changed

| List | Was | Now, as in Jobber |
| --- | --- | --- |
| Quote status | ..., Declined | Changes requested in place of Declined. A quote can't go back to draft. Declined ones became Archived |
| Request status | New, Reviewed, Converted, Spam | New, Converted, Archived. The 25 copied ones shown as Reviewed are archived in Jobber |
| Job type | Service call, Small job, Large project | One-off, Recurring. The 14 recurring jobs in Jobber are now marked as such |
| Job priority | Normal, Urgent, Emergency | Gone: Jobber has none |
| Job list | | "Ending within 30 days" added (recurring jobs only) |
| Job menu | Mark as In Progress | Reopen Job |
| Invoice status | Void | Voided, and Bad debt added. More menu: Close as Bad Debt, Close without a Payment, Reopen Invoice |
| Customer status | Leads, Active | Archived added, with Archive/Unarchive in the More menu |
| Visit status | Scheduled, Confirmed, On the way, Completed, No show | Completed or not |
| File category on a job | Before photo, After photo, Signature, Document | Gone: Jobber has none. Older files keep theirs |
| Expense: reimburse to | No one (paid by the company) | Not reimbursable |
| Home | Requests: New, Reviewed. Quotes: Awaiting response. Jobs: Late | Requests: New. Quotes: Changes requested. Jobs: three lines |

Payment methods were done in PR #72.

## Different, and why

- Marking a quote as "Changes requested" is done by hand: in Jobber the customer does it in the client hub, which we don't have.
- Item types follow QuickBooks. Roles wait for Daniel's answers (`docs/proposals/2026-12-18-team-permissions.md`).
- Expenses have Reviewed / Not reviewed, which Jobber doesn't.

## Not built yet

- Assessments (a visit before the quote). Jobber's other request statuses all come from them: Unscheduled, Today,
  Upcoming, Overdue, Assessment complete, and Needs approval from online booking. No request in Jobber had one of these on December 29.
  The Testing page now compares request statuses, so one that does will be listed there.
- Making a recurring job here. The copied ones are shown, with their visits.
- Reasons for archiving a quote or voiding an invoice; lead source, title and tags on a customer.

## Still to check in the account

Timesheet labels, invoice payment terms, how a request's source is shown, and expense accounting codes.
