# Progress invoices (payment schedule): design

Approved by Connor on 25 Dec 2026. Copies Jobber's "Split into multiple invoices with a payment schedule"
(seen on a live 50/50 job, view only).

**Why:** jobs of up to $100k are billed in parts. The app allowed one active invoice per job.

## What it does
- **Job page → Payment schedule.** Split by % or $. Each payment has a name; together they add up to the job total.
- **Create** makes a draft invoice for that payment, titled "Job title - 1 of 2". Every job line appears with its share
  of the quantity; discount and tax are split too. The last payment bills exactly what's left.
- **Job status:** stays open while billing. When completed it's "Requires invoicing" until every payment is invoiced,
  then archived.
- **Invoiced payments are locked.** If the job price changes, the difference goes to the payments left, in proportion.
  If none are left, the page warns.
- **Void or delete** puts the payment back to "Upcoming".
- **QuickBooks:** each payment is its own normal invoice (no change to the push).
- **Settings → Billing & Taxes → Invoices:** default split (50, 50) and default payment name ("Payment").
- Jobs without a schedule work as before.

## Approaches
1. **Schedule with calculated invoices (chosen).** Can't over- or under-bill.
2. Allow several hand-edited invoices per job. Quicker, but nothing checks the amounts.

## Different from Jobber
- Set up on the job page, not on the new-job form: our jobs get their line items after saving.

## Not included
- Deposits on quotes, due dates per payment, copying the schedule with Create Similar Job.
