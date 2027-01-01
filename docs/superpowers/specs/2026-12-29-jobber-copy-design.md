# Jobber copy and Testing page: design

Agreed with Connor on 29 Dec 2026. Replaces an earlier version with a separate test site, which was more than needed:
**the whole of Stone Systems is still in testing**, so Jobber's data is copied straight into it.

**Why:** real jobs, worked out by our software and compared with Jobber, show what we got wrong before the switch.

## What it does
- **A "Testing" page in the sidebar, under Offices** (admins only). It lists errors and differences.
- **Copies Jobber into Stone Systems**, one way: team, customers, properties, requests, quotes, jobs, visits, hours,
  expenses, invoices. "Copy now", and once a day by itself. Copying again updates; it never makes doubles.
- **Our app works out** totals, tax, balances, hours and statuses, then compares them with Jobber's.
- **Reads payments and invoices from the real QuickBooks**, to check them and to test bringing payments back. Anything
  the app *writes* to QuickBooks goes to the sandbox.

```
Testing
Last copied from Jobber: today 2:15 PM        [Copy now]  [Report a problem]
Different 6 · Waiting 3 · Explained 9 · Can't be copied 2

Record          What      Jobber      Ours        Status
Invoice #1042   Total     $480.00     $475.00     New
Job #318        Hours     12h 30m     12h 0m      Looking into it
Invoice #1038   Payment   Not paid    Paid (QB)   Waiting to be marked in Jobber
```
(Made-up rows.)
- Status: New, Looking into it, Explained (needs a note), Waiting, Fixed. Fixed is set by itself when the difference has
  gone. An explained row comes back if its numbers change.
- Open a row for both versions side by side, notes, and links to both records.
- Failed copies and QuickBooks errors are listed too. "Report a problem" is for anything else.

## Rules
- **Nothing is ever sent to Jobber**: read permissions only, and our code refuses anything but reading.
- **Nothing is ever written to the real QuickBooks.** That connection can only fetch.
- Copied invoices and payments are never sent to QuickBooks automatically.
- Copied team members can't sign in until someone sets them up. Existing users are left as they are.
- Jobber's numbers are kept. A test record already using one is given a new number above Jobber's highest.
- Records already in Stone Systems are otherwise left alone.
- What our app can't hold (such as an invoice for several jobs) is listed, not forced in.
- A stopped copy continues where it was, and never marks anything as removed or fixed.

## At the switch from Jobber
Clear Stone Systems, copy everything from Jobber one last time, and remove the Testing page. The code is kept in
`testing` folders and `testing_` tables, so it comes out in one PR.

**Keep all team logins and permissions** (Connor, 2027-01-01). Clearing removes business records (customers, quotes, jobs,
visits, invoices and so on), never team members. Each person keeps their login email, password, permissions, office, labor
cost and active status, so nobody has to be set up again.
- Keep the offices too, and the links between team members and Jobber until the last copy is done. Without the links,
  someone whose email was changed here would be added a second time.
- Before and after, compare the list of team members and their access, and check that someone already set up can log in.

## Tax: worked out as Jobber does
Connor, 2026-12-29: new invoices mustn't come to a different total than in Jobber, so the app follows Jobber's rules
(`lib/totals.ts`). This replaces the earlier "we keep our rule".
- **Discounts.** On quotes and jobs the discount comes off the untaxed lines first; only what's left lowers the tax. A
  new invoice shares it between taxed and untaxed lines. An invoice for part of a job follows the job, so the parts add
  up. That last rule rests on one Jobber invoice (#2406). A record keeps the rule it was made with.
- **Pennies.** A rate made up of state and county parts is rounded part by part. A rate in Settings can be typed as
  "4.75 + 2 + 0.5".
- **Which rate.** A new record starts with its property's tax rate, otherwise the default.
- **Checked against what Jobber has:** 407 of 408 invoices, 281 of 283 quotes and all 642 jobs come to the same tax.
- **A copied record has Jobber's figures, to the cent.** Where our rules give another cent (quote #1280), or Jobber's own
  total isn't the sum of the rest (invoices #2042, #2048, #2061), Jobber's tax or total is kept on the record
  (`quotes.tax_amount`, `jobs.tax_amount`, `invoices.tax_amount`, `invoices.billed_total`). Changing a line, the discount or
  the tax clears it and works it out again. A difference is never left as Explained because of rounding.

Source: https://help.getjobber.com/en/articles/discounts/ (updated 9 Dec 2026).

## Approaches
1. **Copy into the site as it is (chosen by Connor).** Simple, and everyone sees real jobs while testing.
2. A second site with its own database. Keeps test data apart, but more to set up and nothing here needs it.

## Settings
Copy once a day (on or off), and which kinds of record to compare.

## Not included
Sending to Jobber, photos and attachments, and fixing the differences found (each is its own change).
