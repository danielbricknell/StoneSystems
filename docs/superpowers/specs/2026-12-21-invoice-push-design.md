# Push invoices to QuickBooks

Approved by Connor in chat, 2026-12-21.

## Why

Stone Systems doesn't take payments in the app. Invoices go to QuickBooks and are sent and paid from there (QuickBooks payment link). Today Jobber syncs one way and Adam retypes or re-checks things by hand. This makes an invoice appear in QuickBooks by itself once it's ready, with no retyping.

## Goals

- "Mark as Sent" creates the invoice in QuickBooks. It does **not** email the customer; the team sends it from QuickBooks.
- Our invoice number goes to QuickBooks as its invoice number (DocNumber).
- QuickBooks totals always equal the app's totals: the app's tax amount is sent.
- Edits to an invoice already in QuickBooks update it there; Void voids it there; Mark as Draft voids the QuickBooks copy.
- A failure never loses anything: the invoice stays Sent, shows "Not in QuickBooks yet" with the reason and a Retry button.

## Customers (Connor's rule)

- Only customers with an invoice are ever created in QuickBooks.
- A customer is created in QuickBooks with their correct **legal name**, and only after someone has reviewed it. No automatic creation and no automatic name matching.
- Review screen: **Invoices → QuickBooks review** (`/invoices/quickbooks-review`, needs `view_financials`). It lists each customer who has a sent invoice but no QuickBooks link. For each: the app's name, address, email, phone, the invoices waiting; a "Legal name in QuickBooks" field (prefilled with the app's name); QuickBooks customers with a similar name, each with "Use this customer". "Create in QuickBooks" creates it with the legal name. Either way the customer is linked and their waiting invoices are pushed straight away.
- The Invoices list shows a banner, "N customers waiting for QuickBooks review", linking there. The invoice page says "Waiting for customer review" instead of offering Retry.

## Settings (new, Settings → QuickBooks → Invoices)

- Push invoices to QuickBooks: on/off (default on).
- Item for lines typed by hand (or items not from QuickBooks): a QuickBooks Service/NonInventory item (default: automatic = an item named "Services", else the first Service item).
- QuickBooks sales tax code used for taxed invoices (default: automatic = the company's default tax code). The app's tax amount overrides what QuickBooks would work out.

## Data (add-only migration)

- `customers.qbo_realm_id`, `customers.qbo_name` (the legal name as created/linked in QuickBooks).
- `invoices.qbo_realm_id`, `invoices.qbo_sync_error`.
- A link counts only when its realm is the connected company. A customer linked in another company (the test sandbox) goes back through review.

## Approaches considered

1. **Push on Mark as Sent, customer review gate (chosen).** Matches how Jobber syncs non-draft invoices, and Connor's rule on legal names.
2. Push customers when they're added: rejected, fills QuickBooks with leads who never buy.
3. Nightly batch push: rejected, Connor wants invoices there when they're ready.

## Not in this PR

- Emailing from QuickBooks (`/invoice/{id}/send`).
- Payments coming back from QuickBooks (next PR), and edits made in QuickBooks coming back.

## Checked in the sandbox (2026-12-21)

- QuickBooks keeps our DocNumber through the API even with "Custom transaction numbers" off, so no warning is needed.
- The tax override works: a 10% discount plus 7.25% tax on part of the lines gave 172.41 in both places.
- Pushing again updates the same QuickBooks invoice. Void leaves it at 0 marked "Voided"; sending again makes a new one with the same number.
