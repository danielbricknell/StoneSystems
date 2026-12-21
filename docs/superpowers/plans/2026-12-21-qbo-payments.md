# QuickBooks Payments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Payments flow both ways between invoices here and QuickBooks.
**Architecture:** `lib/qbo-payments.ts` pushes local payments and pulls QuickBooks' change feed; invoice actions, the webhook, the daily cron and a Settings button call it.
**Tech Stack:** Next.js 14 server actions, Prisma 5, QuickBooks Online API v3 (`qboFetch`).
**Spec:** `docs/superpowers/specs/2026-12-21-qbo-payments-design.md`

## Global Constraints

- Branch `claude/qbo-payments`; PR; Connor approves the merge; live Back Up Now before merging (migration).
- Migration only adds columns/index and drops NOT NULL on `recorded_by`. Never reset or use a shadow DB.
- Verified with sandbox probe scripts and a local click-test; `npm run build` before push.

## Review Focus

- Webhook arrives before our push saves `qboPaymentId`: matched by memo, no duplicate row. Test: pull right after push leaves one row.
- One QuickBooks payment over two of our invoices: two rows; deleting it in QuickBooks removes both and both invoices return to Sent.
- A QuickBooks payment for an invoice we don't have (Jobber-era): ignored.
- A payment recorded here on an invoice waiting for review: pushed when the invoice is pushed.
- Deleting a QuickBooks-origin payment here: refused with a message.

---

### Task 1: Migration
- [x] Columns + unique index + `recorded_by` optional; `recorder` relation optional; fix pages that read `payment.recorder.name` to show "QuickBooks" when empty. `npx tsc --noEmit` passes.

### Task 2: `lib/qbo-payments.ts`
Produces:
- `pushPayment(paymentId: string): Promise<"pushed" | "waiting" | "off" | "failed">`
- `pushPendingPayments(invoiceId: string): Promise<void>` (called by `pushInvoice` after success)
- `deletePaymentInQuickBooks(paymentId: string): Promise<void>` (throws with the reason)
- `syncPaymentsFromQuickBooks(): Promise<PaymentSyncSummary>` where `PaymentSyncSummary = { at: string; ok: boolean; added: number; updated: number; removed: number; message?: string }`, saved under `status.qbo.paymentSync`; first run looks back 30 days (the feed's limit).
- [x] Probe: record a payment locally → push → appears in QuickBooks linked to the invoice; create a payment in QuickBooks via the API → sync → row here, invoice Paid; delete it in QuickBooks → sync → row gone, invoice Sent.

### Task 3: Wiring and UI
- [x] `recordPayment` / `deletePayment` call push/delete; `pushInvoice` pushes waiting payments; webhook handles `payment`; daily cron runs the sync; Settings → QuickBooks gets "Sync payments now" with the last result; payment rows show "QuickBooks" as recorder and any push error with Retry.
- [x] Click-test, build, PR.

## Progress log

- 2026-12-21: Built on `claude/qbo-payments`. Sandbox checks: payment recorded here pushed against the invoice; sync matched it (no duplicate), including when its QuickBooks id wasn't saved yet; a payment made in QuickBooks came in and made the invoice Paid; deleting it in QuickBooks set the invoice back to Sent; deleting our payment here deleted it in QuickBooks. Click-tested Record Payment, Sync payments now and Delete. `npm run build` passes. Live webhook needs the Payment entity ticked in the Intuit app's webhook settings (daily check covers it until then).
