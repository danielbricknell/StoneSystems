# Invoice Push to QuickBooks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sent invoices appear in QuickBooks by themselves, under a customer whose legal name someone has reviewed.

**Architecture:** A new server module `lib/qbo-invoices.ts` builds and sends QuickBooks invoices and customers. Invoice server actions call it after their database transaction commits; a failure is stored on the invoice (`qboSyncError`), never thrown at the user. A review page links or creates QuickBooks customers, then pushes their waiting invoices.

**Tech Stack:** Next.js 14 server actions, Prisma 5 (Postgres), QuickBooks Online Accounting API v3 through `qboFetch` in `lib/qbo.ts`.

**Spec:** `docs/superpowers/specs/2026-12-21-invoice-push-design.md`

## Global Constraints

- Never commit to main; branch `claude/invoice-push`; PR only; Connor approves the merge.
- The migration is add-only. Never run reset, force-reset, accept-data-loss or a shadow database URL (a hook blocks them).
- Dates sent to QuickBooks are Eastern `YYYY-MM-DD` strings, already stored as such (`issueDate`, `dueDate`). No `toISOString()`.
- UI says "Customers". Buttons follow the Jobber look (`btn`, `row-menu-item`).
- New values go in Settings (`qbo.invoices`), not code.
- No unit-test runner exists: each task is verified with a sandbox probe script (`npx tsx .claude/<probe>.ts`, run with `.env.local` sourced and DATABASE_URL on 127.0.0.1) and by click-testing in the local preview on port 3000 (`TZ=UTC QBO_REDIRECT_URI="http://localhost:3000/api/qbo/callback" npx next dev -p 3000`).
- `npm run build` passes before the push.

## Review Focus

- A customer linked to another QuickBooks company (the sandbox, before the switch to live) must go back through review, not push to a foreign id. Test: set a customer's `qboRealmId` to "x" and mark an invoice sent; it lands on the review page.
- QuickBooks down or refusing: Mark as Sent still succeeds and the error shows on the invoice. Test: push with an invalid item setting; the invoice is Sent with the error and Retry.
- Line with no QuickBooks item (typed by hand, or an item from another realm, or a bundle line): uses the fallback item. Test: invoice with a hand-typed line pushes.
- A discount and tax together: the QuickBooks total equals the app total to the cent. Test: probe compares `TotalAmt` with `invoice.total`.
- Pushing pushes twice (double click, Retry after a slow success): never creates two QuickBooks invoices. Test: a pushed invoice (has `qboInvoiceId`) Retry updates rather than creates.

---

### Task 1: Migration and settings

**Files:**
- Modify: `prisma/schema.prisma` (Customer, Invoice)
- Create: `prisma/migrations/20261221180000_add_qbo_invoice_links/migration.sql`
- Modify: `lib/settings.ts`

**Interfaces:**
- Produces: `Customer.qboRealmId String?`, `Customer.qboName String?`, `Invoice.qboRealmId String?`, `Invoice.qboSyncError String?`; setting `"qbo.invoices"` of type `QboInvoiceSettings = { enabled: boolean; itemId: string | null; taxCodeId: string | null }`, default `{ enabled: true, itemId: null, taxCodeId: null }`.

- [x] Add the four columns (`qbo_realm_id`, `qbo_name`, `qbo_realm_id`, `qbo_sync_error`), all nullable; write the SQL by hand (`ALTER TABLE ... ADD COLUMN`), apply with `npx prisma migrate deploy` on the local DB, then `npx prisma generate`.
- [x] Add the setting with a parser (ids must match `/^\d+$/` or be null).
- [x] Verify: `npx tsc --noEmit` passes. Commit "Add QuickBooks links for customers and invoices".

### Task 2: `lib/qbo-invoices.ts`

**Interfaces:**
- Consumes: `qboFetch`, `getConnection` (lib/qbo.ts), `getSetting("qbo.invoices")`, `totalsFor` (lib/totals.ts).
- Produces:
  - `customerLinked(c: { qboId: string | null; qboRealmId: string | null }, realmId: string): boolean`
  - `pushInvoice(invoiceId: string): Promise<"pushed" | "needs_review" | "off" | "failed">` — creates or (if `qboInvoiceId` in this realm) updates; on success sets `qboInvoiceId`, `qboRealmId`, `syncedAt`, clears `qboSyncError`; on failure stores the message; on unlinked customer sets `customer.qboSyncStatus = "pending"`.
  - `voidInvoiceInQuickBooks(invoiceId: string): Promise<void>` — voids if pushed in this realm; errors stored like `pushInvoice`.
  - `findQuickBooksCustomers(name: string): Promise<{ id: string; name: string; email: string | null; address: string | null }[]>` — `DisplayName LIKE '%word%'` on the longest word, up to 10.
  - `linkCustomer(customerId: string, qbo: { id: string } | { createWithName: string }): Promise<void>` — creates (DisplayName = legal name, BillAddr.Line1 = billingAddress, email, phone) or reads the chosen one; saves `qboId`, `qboRealmId`, `qboName`, `qboSyncStatus = "synced"`; then `pushInvoice` for each sent/overdue invoice of that customer without a `qboInvoiceId` in this realm.
  - `invoicePreferences(): Promise<{ customNumbers: boolean }>`

Invoice body: `CustomerRef`, `DocNumber: String(number)`, `TxnDate: issueDate`, `DueDate`, `CustomerMemo` (message), `PrivateNote` "Stone Systems invoice #N", lines `SalesItemLineDetail { ItemRef, Qty, UnitPrice, TaxCodeRef: TAX|NON }` with `Amount`, a `DiscountLineDetail` line when there's a discount, and `TxnTaxDetail { TxnTaxCodeRef, TotalTax }` when tax > 0. ItemRef = the line's inventory item's `qboItemId` if it's in this realm and not a Group, else the setting's item, else automatic (Service item named "Services", else first active Service).

- [x] Write `.claude/probe-invoice-push.ts`: picks a sent local invoice, runs `pushInvoice`, reads it back from QuickBooks, prints DocNumber, TotalAmt vs `invoice.total`, customer name.
- [x] Implement; run the probe against the sandbox: totals match, DocNumber kept (turn on custom numbers in the sandbox if needed), re-running updates rather than creates.
- [x] Commit "Push invoices and customers to QuickBooks".

### Task 3: Hook into invoice actions

**Files:** `app/invoices/actions.ts`

- [x] After commit: `markInvoiceSent` → `pushInvoice`; `updateInvoice`, line add/edit/delete, `updateInvoicePricing` → `pushInvoice` only if the invoice is already in QuickBooks; `voidInvoice` and `markInvoiceDraft` → `voidInvoiceInQuickBooks` then clear `qboInvoiceId`. New action `retryQuickBooksPush(invoiceId)`.
- [x] Click-test: mark sent → appears in sandbox; edit a line → updated there; void → voided there.
- [x] Commit "Send invoice changes to QuickBooks".

### Task 4: Review page and UI

**Files:**
- Create: `app/invoices/quickbooks-review/page.tsx`, `app/invoices/quickbooks-review/actions.ts`
- Modify: `app/invoices/page.tsx` (banner), `app/invoices/[id]/page.tsx` (status line + Retry), `app/settings/quickbooks/page.tsx` + `app/settings/actions.ts` (Invoices card)

- [x] Review page per spec; "Use this customer" / "Create in QuickBooks" (legal name required, trimmed, max 100 chars, QuickBooks' DisplayName limit).
- [x] Invoice page line: "In QuickBooks · synced <time>", "Waiting for customer review" (link), or "Not in QuickBooks yet: <error>" + Retry.
- [x] Settings card: on/off, item picker, tax code picker, custom-numbers warning.
- [x] Click-test every button in the local preview; `npm run build`; commit; push; PR flagged for the migration.

## Progress log

- 2026-12-21: All tasks done on `claude/invoice-push`. Sandbox checks: review gate, duplicate-name refusal, Use this customer, push with discount + tax (totals match), line edit updates QuickBooks, a bad fallback item shows the error and Retry fixes it, Mark as Draft and Void void the QuickBooks copy, re-sending makes a fresh one. `npm run build` passes. Plan change: no "Custom transaction numbers" warning (QuickBooks keeps our DocNumber anyway). Not built: a start date before which invoices aren't sent (raise before go-live).
