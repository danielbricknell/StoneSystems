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

- Time tracked on a request. In Jobber the crew can clock in on an assessment, and its hours are on the request under
  Labor. Here time is on a job or a category only, so copied hours like that arrive as General.
- A request's salesperson, checklists and line items. "Needs approval", which comes from online booking.
- Billing a recurring job per visit or at a fixed price, with its invoice reminders. Next, in its own pull request.
- Reasons for archiving a quote or voiding an invoice; lead source, title and tags on a customer.

## Assessments (built December 30)

A request can have an on-site assessment, as in Jobber: instructions, date and times (or Anytime, or Schedule later) and
a team. It's on the Schedule (new filter: Type), in My Visits and among today's visits on Home. The request's status follows from it:
Unscheduled, Today, Upcoming, Overdue, Assessment complete. Converting or archiving a request completes it.
Several requests in Jobber turned out to have had one (all completed), so the copy brings them too.

## Recurring jobs (built December 31)

New Job has One-off and Recurring. A recurring job has a start date, times (or Anytime), how it repeats and an end; its visits are made at once.
"Edit All Visits" changes the ones that aren't completed. Completing or closing a job with open visits asks whether to complete or remove them.

- A visit that isn't completed and is older than the last completed one keeps its day; only its times, team and instructions change.
- "Monthly on the 31st" falls on the last day of a shorter month. What Jobber does then wasn't checked.
- The copy brings Jobber's own rule (`visitSchedule`, "FREQ=DAILY"). A rule we can't follow is left out; the visits come either way.
- Job #756 (recurring, over, no visits) went from Active to Action required in Jobber by December 31. Ours now says the same: Action required
  once its dates have passed, Active while it runs without visits.

## Read in the account

- Payment terms: Due upon receipt, Net 7, Net 15, Net 30, Net 45, Net 60, End of the month, End of next month, and your own.
  Different defaults for residential and commercial clients, and per client. Ours is only a number of days: **still to do**.
- Accounting codes: none set up. Custom fields: none seen.
- Recurring job: repeats daily, weekly, every 2 weeks, monthly, as needed, or custom (every N days, weeks, months or years, on chosen weekdays);
  ends after a time or on a date. Billing is per visit or a fixed price, with invoice reminders monthly, after each visit, as needed, when the job
  is closed, or custom.
- Still to read: timesheet labels, and how a request's source is shown.
