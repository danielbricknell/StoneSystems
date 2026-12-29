# Jobber copy and Testing page: design

Status: **approved by Connor** (29 Dec 2026), hosted in the Vercel account already used. Nothing is built yet.

## Why
The new software has only been tested with made-up jobs. Copying the real ones out of Jobber, letting our software
work out its own answers and comparing the two shows what we got wrong before anyone relies on it.

It already works on a small scale. Two real records, checked by hand for this design (Jobber viewed only):

| Record | Jobber | Ours | Why |
|---|---|---|---|
| Invoice #2406 | tax $3,522.26, total $50,324.82 | tax $2,817.80, total $49,620.36 | Jobber took the 20% discount off the untaxed lines first, so tax stayed on the full taxed amount. We spread the discount over every line. |
| Job #790 | total $4,026.71 | total $4,026.70 | Probably Jobber rounds the state and county tax separately. To be confirmed. |

Which tax rule is right is a business question for Daniel or the accountant. This design finds such differences; each
fix is its own change.

## What was agreed
- One way only: Jobber to a **separate test version** with its own database. The live app is not touched.
- **Nothing is sent to Jobber**, including payments marked in QuickBooks. That may come later.
- QuickBooks, both: the test version **writes only to the sandbox** and **only reads the real company**, including
  payments marked there.
- Our app works out totals, tax, balances and hours itself, then compares.
- A **Testing** section at the bottom of the sidebar: admins only, test version only.
- The test version never contacts real customers.

## Not included
- Sending anything to Jobber, or writing to the real QuickBooks.
- Moving the live app over to the copied data. That is a later project, though this copying code should help with it.
- Photos and attachments, Jobber forms, client hub, marketing, and recurring-job rules (their visits are copied).
- Fixing the differences found.

## Approaches
**Getting the data out of Jobber**
1. **Jobber's API, through a private app (chosen).** Automatic, repeatable, complete. Needs a Jobber Developer Center
   account and an admin of the Jobber account to approve the connection once.
2. Exporting spreadsheets. No setup, but by hand each time, and exports may leave out visits or line items.
3. Reading it through Claude's Jobber connection. Fine for spot checks; can't run by itself or feed a page.

**Where the test version runs**
1. **A second Vercel project with its own database (chosen).** Always on, has the secure web address that real
   QuickBooks connections are expected to need, and opens from any computer or phone.
2. Only on Connor's Mac. Nothing to host, but it copies only while the Mac is on, and connecting to the real QuickBooks
   is likely to be refused without a secure web address.

**What gets copied**
1. **Everything, each time (chosen).** 641 jobs and 407 invoices is small. It can't miss a change, and it notices
   records deleted in Jobber.
2. Only what changed. Faster, but a missed change would look like an error in our software.

## How it works

### 1. The test version
- Same code as the live app, so what we test is what we ship.
- It counts as the test version only when **both** are true: the setting `TEST_VERSION=1` in its hosting, **and** a
  marker in its own database put there by a setup script. Setting one by mistake on the live app does nothing. The
  setup script refuses a database that already holds customers.
- Every page has a banner: "TEST VERSION: copied from Jobber. Not the live app."
- Own `SESSION_SECRET`, passwords and file storage. The live app's database address and keys are never put in it.
- Turned off there: the public request form and the nightly backup (it can all be copied again).
- Our app has no email or text sending today. As a second guard, customer emails and phone numbers are left out of
  everything sent to the sandbox, so QuickBooks can't email a real customer either.
- **Not connected to GitHub.** It is built on the Mac and uploaded, so a failed test build never emails Daniel, and
  merging a PR never updates it by surprise. It is updated on purpose after each merge.
- The new tables are created in the live database too, because the code is shared. They stay empty there.

### 2. Reading Jobber
- One file (`lib/jobber.ts`) is the only code that talks to Jobber. It accepts read requests only and refuses anything
  else before it leaves the app. Tests prove this first, before any connection is made.
- When the Jobber app is registered, only read permissions are ticked, so Jobber should refuse changes as well.
- Tokens are encrypted like the QuickBooks ones. Jobber can replace the refresh token on each use, so only one refresh
  runs at a time.
- Jobber limits how much can be read at once. The copy goes page by page, waits when told to, and remembers its place,
  so it can continue after a time limit or a failure.

**Copied, in this order:** team, customers and contacts, properties, requests, quotes, jobs with lines, visits,
time entries, expenses, invoices with lines.

| Jobber | Ours |
|---|---|
| Number of a job, quote or invoice | The same number |
| Team member | A user with no password, so they can't sign in. Matched by email; an existing user is kept as is |
| Line item name + description | Our description, name first. Not linked to stock items, so **stock is not tested by the copy** |
| Quantity, price, taxable, discount, tax rate | Copied. **Line totals, tax and totals are worked out by us** |
| Visit | Times, team, instructions, completed. All-day becomes "Anytime"; nobody becomes "Unassigned" |
| Time entry | Start, end and break copied. **Hours are worked out by us** |
| Invoice | Draft, sent or void copied. **Paid, overdue and balance are worked out by us** |
| Job status | Only whether it was completed, and when. **Late, today, upcoming, requires invoicing and archived are worked out by us** |
| Quote status | Copied, not compared (someone sets it by hand in both) |
| Payment schedule | Copied if Jobber's API gives it. If not, jobs billed in parts are labelled "Missing feature" for status |
| Payment | Not copied. Kept for comparing; ours come from QuickBooks (section 4) |

- Records our app can't hold, such as an invoice covering several jobs or none, are not forced in. They are listed on
  the Testing page as "Can't be copied", with the reason. Each is a gap to decide on.
- Records using something Jobber has and we don't (quote deposits, optional quote lines, tips) are copied, but their
  differences are labelled "Missing feature" and grouped, so they don't hide real mistakes.
- A price or quantity with more decimals than we store is pointed out as that, not as a wrong total.
- Each copied record keeps a link to its Jobber record and Jobber's own answers. Copying again updates it; it never
  makes a second one.
- A copied record changed in the test version is put back at the next copy. Copied records say so at the top, with a
  link to the original in Jobber.
- A record gone from Jobber after a **complete** copy is marked "Removed from Jobber" and left out of comparing. It is
  not deleted. A half-finished copy never marks anything as removed.

### 3. Comparing
Runs after each copy, using the same functions the app's own pages use, so it tests the real thing.

| Record | Compared with Jobber |
|---|---|
| Quote | Subtotal, discount, tax, total |
| Job | Total, amount invoiced, status, number of visits |
| Visit | Late, done or upcoming |
| Time | Hours for each entry, and for each person each week |
| Invoice | Subtotal, discount, tax, total, paid, balance, status |
| Everything | Number of records of each kind |

- An invoice's paid, balance and status are compared from step 3 on, once payments come in from QuickBooks. Before
  that every paid invoice would look wrong.
- Money is compared to the cent and time to the minute. A cent out is shown, not hidden.
- Statuses are compared by meaning, with a fixed list of which Jobber status equals which of ours.
- All dates in Eastern time.

### 4. Reading the real QuickBooks
- A second, separate connection with its own Intuit app, so disconnecting it can't affect the live app's connection.
- One file (`lib/qbo-real.ts`) that can only fetch. It has no way to create, change, void or delete. To my knowledge
  Intuit offers no read-only permission, so this block is ours, and tests prove it before the connection is made.
- In the test version the existing QuickBooks code refuses any company that isn't a sandbox.
- **Invoices:** matched by invoice number, then checked by customer and total. An uncertain match is listed, not
  guessed. Total, tax and balance are compared with ours.
- **Payments:** brought in by the **same code the live app uses**, pointed at the read-only connection. QuickBooks' list of
  changes only goes back 30 days, so the first run uses a separate read of all past payments. Each connection
  remembers its own last check.
- A copied invoice's QuickBooks link always means the real company. After each copy its paid status is worked out again
  from its payments. A customer refund or credit in QuickBooks is labelled "Missing feature".
- **Result for each invoice:**

| QuickBooks | Jobber | Shown as |
|---|---|---|
| Paid | Paid, same amount | Matched |
| Paid | Not paid | Waiting to be marked in Jobber (not an error) |
| Not paid | Paid | Different |
| Different amounts | | Different |

- Copied invoices, customers and payments are **never sent to the sandbox**, whatever button is pressed. Only trials
  are (section 5). A test proves it.

### 5. Trying it in the sandbox
The strongest check, because it tests **making** an invoice, not just copying one.
- On a copied job, **Try in sandbox** makes a separate trial job from the job's lines, discount, tax and payment
  schedule. Our app then creates the invoice as usual and sends it to the sandbox.
- The page puts three side by side: our trial invoice, the sandbox invoice, and the real one (Jobber and QuickBooks).
- The trial has its own customer, "Test: name", without email or phone, and its own high job and invoice numbers, so it
  can't be mixed up with copied records.
- If the payment schedule couldn't be copied, you set the split on the trial job first, as on any job.
- Lines use the sandbox's general service item, so amounts and tax are tested but stock isn't.
- Marking the trial invoice paid in the sandbox tests payments coming back too.
- Trial jobs are labelled "Trial", never overwritten by the copy, and left out of the comparing.

### 6. The Testing page
```
TESTING
  Discrepancies

Last copied from Jobber: today 2:15 PM (complete)    [Copy now]  [Report a problem]
Matched 412 · Different 6 · Waiting 3 · Explained 9 · Missing feature 4 · Can't be copied 2

[Open v] [All kinds v] [Search]
Record          What      Jobber       Ours         Difference   Status
Invoice #2406   Tax       $3,522.26    $2,817.80    -$704.46     New
Job #318        Hours     12h 30m      12h 0m       -30m         Looking into it
Invoice #1038   Payment   Not paid     Paid (QB)                 Waiting to be marked in Jobber
```
(Only the #2406 row is real.)

- **Status:** New, Looking into it, Explained, Waiting, Fixed.
- **Fixed is automatic:** set when the difference is gone at the next complete copy. If it returns, the row opens again
  with its history.
- **Explained** needs a note. The row stays quiet until either number changes, then it opens again.
- Several rows can be ticked and explained at once, for one cause that affects many (such as a cent of rounding).
- **Open a row:** both versions side by side with the lines, notes with who and when, and links to our record and
  Jobber's.
- **Errors** also appear here: a copy that failed or stopped, and failed QuickBooks syncs.
- **Report a problem:** what happened, which page, and an optional screenshot.
- On phones the table becomes cards, as on our other lists.

### Settings (admin, test version only)
How often to copy (default every hour), and which kinds of record to compare (default all). "Copy now" always works.
Hourly needs Vercel's Pro plan; the Hobby plan runs scheduled work once a day. The schedule lives in a separate file
used only by the test version, so it can't affect a live deploy.

### Changes to existing code
- New tables: links to Jobber records, copy runs, findings with their notes, and the two extra connections. All added;
  no existing table changes. **They include a database migration, flagged before each push.**
- The payment pull in `lib/qbo-payments.ts` is changed so it can read from either connection. The live app's behaviour
  must stay the same.

### Easy to remove
- Everything for this lives in its own folders: `lib/testing/`, `app/testing/`, `app/api/testing/`,
  `components/testing/`, and its own tables, all named `testing_...`.
- Existing files only get small hooks, each marked `// TESTING` so one search finds them all.
- To remove it: delete the second Vercel site and its database, then one PR deletes the folders, hooks and tables. The
  live app's data isn't involved, because no copied data was ever in it.

## Order of work
Each step is its own PR, useful by itself, and approved separately.
1. **Test version and copy:** safety blocks, Jobber connection, customers to visits, Testing page with counts, visits
   and job and quote totals.
2. **Money and hours:** invoices (totals only), time entries, expenses.
3. **Real QuickBooks:** read-only connection, invoices, payments, and paid, balance and status.
4. **Sandbox trials.**

## How we'll know it's right
- Tests: a write to Jobber or the real QuickBooks is refused; test features stay off unless both markers are present;
  comparing, reopening and "fixed" behave as described.
- The first copy runs against a throwaway local database and 20 records are checked by eye against Jobber.
- The copy is run twice in a row: the second changes nothing.
- A copy is stopped halfway and continued: nothing doubled, nothing marked removed.
- #2406 and #790 appear as differences.

## Needed before building
1. **Jobber:** a Developer Center account, and an admin of the Jobber account to approve read-only access. Jobber says
   an app for one business is allowed and I found no plan requirement in its help page, but another site claims a
   higher plan is needed. Trying it is the way to find out. **If refused, we stop and look at spreadsheets instead.**
2. **Vercel and database:** a second site in the Vercel account already used, with its own database. Connor's Vercel
   login can't see that account, so Daniel needs to give access. To find out: whether it has the Pro plan, and any cost.
3. **Intuit (step 3 only):** a second Intuit app with production keys. Intuit reviews apps before giving those, private
   ones included, so this can start early.
4. **Daniel's agreement** that a second copy of customer, job and hours data will exist, behind a login.

## Left to the builder
Table layouts, page sizes, how the copy continues between time limits, and Jobber field names, which are confirmed
from its API once connected. If time entries or expenses can't be read, they are left out and said so on the page.
