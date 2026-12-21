# Payments both ways with QuickBooks

Approved by Connor in chat, 2026-12-21 (option A: keep Record Payment and send it to QuickBooks).

## Why

Customers pay through the QuickBooks payment link, or the office records payments in QuickBooks. Today (Jobber) Adam marks invoices paid by hand every day. Invoices here should show as paid by themselves, and a payment recorded here (e.g. a check handed to the crew) should reach QuickBooks without retyping, as Jobber does.

## Goals

- A QuickBooks payment applied to one of our invoices appears here (date, amount, method, reference) within seconds (webhook), with a daily check and "Sync payments now" as backup. The invoice turns Paid at zero balance, and back to Sent if a payment is removed.
- A payment deleted or changed in QuickBooks is deleted or changed here.
- Record Payment here creates the payment in QuickBooks, linked to the invoice. If the invoice isn't in QuickBooks yet (customer waiting for review), the payment waits and goes with the invoice.
- Deleting a payment recorded here deletes it in QuickBooks. A payment that came from QuickBooks can only be removed in QuickBooks (it may cover other invoices).
- Never counted twice: each payment row remembers its QuickBooks payment.

## Approach

QuickBooks' change feed (`/cdc?entities=Payment&changedSince=`) gives every payment created, changed or deleted since the last check, so one routine serves the webhook, the daily cron and the button. One QuickBooks payment can cover several invoices: it becomes one row here per invoice of ours. Our own pushes carry "Stone Systems payment <id>" in the QuickBooks memo, so if the webhook arrives before the push is saved, the row is matched, not duplicated.

Rejected: polling every invoice's balance (no dates or methods, many calls); hiding Record Payment (option B, Connor chose A).

## Data (migration, nothing removed)

- `payments.qbo_payment_id`, `payments.qbo_realm_id`, `payments.qbo_sync_error`, unique on (realm, QuickBooks payment, invoice).
- `payments.recorded_by` becomes optional: empty means it came from QuickBooks (shown as "QuickBooks").
- Last payment sync time kept under `status.qbo.paymentSync` in app settings.

## Settings

None new: payments follow "Send invoices to QuickBooks". A QuickBooks payment method is matched by name to Settings → Billing & Taxes → Payment methods, else "Other"; a method sent to QuickBooks uses the QuickBooks payment method of the same name if there is one.

## Not in this PR

- Edits made to invoices in QuickBooks coming back here.
- Refunds and credit memos.
