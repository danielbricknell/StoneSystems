# Vendors: design

Asked for by Daniel, 29 Dec 2026: "I want a section called 'Vendors' to save details of people we buy from."
Connor: connect it to parts and expenses, allow several vendors per part, and keep track of prices.

**Status:** approved by Connor, 29 Dec 2026.

**Goal:** the office can look up who sells a part, what they charge and how to reach them.

## What it does

**Vendors page**, in the sidebar next to Inventory. A searchable list, laid out like Customers, with New Vendor.

**A vendor** has a name (the only required field), phone, email, website, address, account number, notes, and any number
of contacts.

```
ABC Supply                                       [Edit]
Phone, email, website, address, account no., notes
Contacts   Jane (sales), Bob (accounts)

Parts                                        [Add part]
Item             Price     Updated     Before
Door closer      $42.50    Dec 29      $39.00 (Aug 3)
Cable 500ft      $88.00    Nov 12      -

Expenses
Dec 12   Cable and anchors   $84.20   Job #318
```

**A part** gets a Vendors card on its Inventory page:

```
Vendors                                    [Add vendor]
ABC Supply  Default   $42.50    Updated Dec 29
Home Depot           $47.99    Updated Nov 2
```
(Made-up details.)

- Vendors and prices can be added and changed from either page. A price can be left blank.
- **One vendor is the default**, chosen for each part. The first one added is the default until someone changes it.
- **Every price change is kept**, with its date and who changed it. Opening a price shows the full list.
- Bundles have no vendors of their own; the parts in them do.

**An expense** gets an optional Vendor dropdown. The Item box stays. Existing expenses have no vendor set.

**Search** finds vendors by name, contact, phone, email and account number.

## Rules

- **Vendor prices never change a part's unit cost, selling price or anything in QuickBooks.** A part's unit cost goes
  to and from QuickBooks, so it stays separate. A QuickBooks sync never changes vendors or their prices.
- **An expense doesn't update a vendor's price.** Its total can cover several things, so prices are typed in.
- Field techs can pick a vendor on an expense, but can't open Vendors. Office staff who can edit customers can edit
  vendors. A vendor's expenses only show to people who may see everyone's expenses.
- A vendor with parts or expenses can't be deleted, only made inactive: hidden from dropdowns, kept on old records.
- Taking a vendor off a part keeps its past prices, and they come back if it's added again.
- "Delete all inventory" in Settings also removes those parts' vendor prices, and its warning will say so. The vendors
  stay.
- Dates are US Eastern.

## Approaches

1. One usual vendor per part. Quickest to fill in, but loses who else sells it.
2. Several vendors per part, no prices. Shows who sells it, but not what they charge.
3. **Several vendors per part, with prices (chosen by Connor).** More to type in, but prices can be compared, and it's
   what monthly price checks would need.

## Data

New tables: vendors, vendor contacts, the vendors of each part, and their prices. One new optional column on expenses.
Nothing existing is changed or removed. The migration runs on the live database when the PR is merged.

## Settings

None: there are no business values here to set.

## Different from Jobber

We don't know of a Vendors page in Jobber. Check before building, and match it if there is one. Otherwise it follows our
Customers page.

## Not included

Copying vendors from QuickBooks (the app is on the test company), checking supplier websites for prices, purchase
orders, vendors' own part numbers, and linking an expense to the exact parts bought.
