# Custom Business Software Planning — 8 Dec 2026

- **Source:** Wispr Flow meeting notes, https://notes.wisprflow.ai/shared/6YJdVxsDnPvhwdZeu4AfOmApj4ixWgI9CAWaSuSqxUg (full transcript there)
- **Attendees:** Connor Morley; Daniel (Stone Systems owner, "Speaker 2" in the transcript)
- Saved here so future sessions don't need the link.

## Summary

Connor will build a custom field service platform with Claude, GitHub and Vercel to replace Jobber, keeping QuickBooks for accounting and payroll; roughly 2 to 3 months, no deadline, paid hourly.

### Why replace Jobber
- Daniel started a custom app about three months ago but ran out of time and kept paying for Jobber; work resumes from that code.
- Jobber covers clients, requests, quotes, jobs, invoices, payments, marketing, price book, expenses and timesheets, but has real gaps:
  - **Schedule:** the day view lists technicians/crews down the left, but week and month views lose them, so open capacity ("who has no work next week?") is hard to see. The new app must keep technicians (grouped by crew) down the left in day, week **and** month view, with days across the top.
  - **Marketing:** emails only reach a client's main contacts (e.g. Camden Living: 31 properties, 73 contacts). The new app should be able to email all contacts at all properties of a client. They currently use Mailchimp; want it all in one platform.
  - **QuickBooks sync is one-way** (Jobber → QBO), so Adam manually marks paid invoices in Jobber every day. The new app must sync both ways.
- Jobber costs about $5,700/year for 15 users, around $6,000 with extra seats; 16 seats assigned.
- Main gain is functionality and automation; cost savings later.

### Scope of the new software
- QuickBooks pushes and pulls seamlessly; the new software runs the business while QuickBooks handles final books, reporting (balance sheet, P&L) and payroll.
- Payments: either a processor like Stripe (pay links on invoices) or push invoices to QuickBooks and send them with QuickBooks' payment links.
- Inventory must sync with QuickBooks and show stock on hand when quoting (green count, or red zero). Also a stock report.
  - Uses QuickBooks terms: service, inventory item, non-inventory item, bundle. (Jobber calls this the "price book"; the old app called it "inventory".)
  - Some items are wrongly loaded as non-inventory in QuickBooks; Daniel will fix (export, edit, re-import).
- Idea: Claude logs into supplier websites monthly to check part prices and lists changes for a manager to review and approve.
- Mobile: a web app installable from the browser, with quick access to core features plus a "More" menu.
- Not needed now: AI receptionist, pipeline, insights heat map, community. Dashboard items and marketing can be added later.
- Later: client-facing hub (customers log in to see invoices/quotes, approve quotes, request changes, see scheduled visit times), phone app, customer app. Possibly a troubleshooting helper / chat on the website.
- Daniel estimates 2 to 3 months of building and tweaking.

### Jobber features shown in the meeting (to copy)
- **Clients** with multiple properties and many contacts (contacts can be tied to specific properties); a main contact (e.g. accounts payable) gets the bills.
- **Requests** (leads / service calls), **Quotes** (from templates or blank), **Jobs** (client, site, date/time range, parts, schedule; can email the customer the scheduled dates), **Invoices** (on completion or progress billing), **Payments**.
- **Expenses:** technicians photograph receipts (e.g. Home Depot) and attach them to the job.
- **Timesheets:** clock in/out for the day; start/stop a timer on a job when on site; time categories like driving, supplies, 15-min break. Managers can clock in for people under them. Job page has a **Labor** section showing clocked times and cost (cost per technician built from pay, tool allowance and other factors).
- **Schedule:** crews — Charlotte (Chad, Kayla, Leon, Matthew, Reuben, Zach), Raleigh (Alan, Anthony, Ever, Jamar, Kenneth, Omar), and a Sofia special-job crew (2 people).
- **Mobile app:** home screen with today's schedule and a map; clock in; view own/others' schedules; visit page with address (tap → Google Maps), "On My Way" (texts/emails the customer), start visit, timer; search across clients, work, notes, files; job files (e.g. a parking-spot photo); take photos with notes and @mention someone (they get notified); Manage Team.
- **Messaging:** built-in phone number to text clients two-way, from phone or the desktop messaging center.
- **Permission levels:** field crew, senior field crew, crew lead, manager, admin, custom. (Manager hid Payments, Bookkeeping and Price Book, so Connor was made admin.)

### Tools and access set up
- Connor added as a GitHub collaborator on the existing repo, and as a user in the running app (stone-systems.vercel.app).
- Vercel deploys from GitHub; hobby tier is fine now; Pro (previously ~$20/month) likely needed once data, PDFs and photos are stored.
- Connor uses a personal Claude Pro account for now; the company Claude account needs an email on the company domain.
- Connor made admin in Jobber.
- Connor added to a Telegram chat with Daniel, Kenneth, Reuben and Adam for software questions and testing requests.

### Working arrangement
- No deadline. Daniel plans a year-end stocktake so QuickBooks inventory is correct before syncing to the new software.
- Daniel is restructuring to step back from daily operations and may have more work.

### Next steps
- (Connor) Start making changes to the existing app using the GitHub repo and Claude.
- (Connor) Create a QuickBooks Online Developer Sandbox account to test QuickBooks sync, then move to the live account when ready.
- (Connor) Send logged hours to Daniel for payment.
- (Daniel) Correct item types (inventory vs non-inventory) in QuickBooks.
- (Daniel) Year-end stocktake to get QuickBooks inventory correct.

### Decisions made
- QuickBooks remains the accounting and payroll platform; the custom software will not do accounting.
- Internal website comes first; client-facing hub and customer app come later.
