# Jobber parity test — started 11 Dec 2026

Side-by-side test of every Stone Systems feature against Jobber, using the 8 Dec planning meeting
(`docs/meetings/2026-12-08-custom-business-software-planning.md`) as the requirements list.

- Stone Systems: local preview http://localhost:3000, admin test login, fresh local DB.
- Jobber: https://secure.getjobber.com (Connor's account) — **look only, never change live Jobber data**.

Status: ✅ matches · ⚠️ works but differs from Jobber · ❌ broken / missing · ⏭️ not in scope yet (meeting said later)

## 1. Shell and navigation
| # | Check | Jobber | Stone Systems | Status | Notes |
|---|---|---|---|---|---|
| 1.1 | Sidebar items, order and names | Create, Home, Schedule / Clients, Requests, Quotes, Jobs, Invoices, Payments / Marketing, Receptionist, Pricebook, Pipeline, Insights, Expenses, Timesheets | Home, Schedule, My Visits / Customers, Requests, Quotes, Jobs, Invoices / Inventory, Timesheets, Depots | ⚠️ | "Customers" is deliberate (Connor, 11 Dec) — keep it. No Payments or Expenses pages. Inventory vs Pricebook is a deliberate QuickBooks-terms choice. Home page is still the dev placeholder ("Scaffold is up. Schema lives in prisma/schema.prisma") — ❌ vs Jobber's Workflow cards + Today's appointments + Alerts. |
| 1.2 | Gear icon top-right → Settings, Manage Team | Name/email, Settings, Account and Billing, Manage Team, …, Log Out | Name/email/role, Settings, Manage Team, Log Out | ✅ | |
| 1.3 | Global search (clients, work, notes, files) | Top bar "Press / to search" overlay | Top bar box → /search page; finds properties and contacts | ✅ | Works; overlay vs page is a small layout difference. Re-test work/notes once data exists. |
| 1.4 | "Create" / + menu | Top of sidebar: Client, Request, Quote, Job, Invoice | Mobile only (+ button); nothing on desktop | ❌ | Add a Create menu at the top of the desktop sidebar. |
| 1.5 | Button hover highlight, no underline | Yes | Global CSS: button-style links highlight, no underline | ✅ | Checked in CSS, not every button visually. |
| 1.6 | Mobile web app: install, quick links + "More" menu | Mobile app | Bottom tabs Home, Schedule, Timesheet, Search, More + floating + button; web manifest present | ✅ | Install prompt not tested. |

## 2. Clients
| # | Check | Jobber | Stone Systems | Status | Notes |
|---|---|---|---|---|---|
| 2.1 | Client list, filters, search | Stats cards (new leads, new clients, total), tag filter, status filter, search box, sortable columns, More Actions | Plain table: name, phone, email, property count | ⚠️ | No filters, search box, sorting, tags or status. |
| 2.2 | New client form | Title, first/last, company, phones, emails, lead source, tags, additional contacts, property address(es), tax rate, billing-same-as-property, property contacts; Save / Save and Create Another | Name, phone, email, billing address, notes | ⚠️ | Property and contacts can only be added after saving. Works. |
| 2.3 | Multiple properties per client | Yes, searchable table, edit + map per row | Yes, add with label/address/notes | ⚠️ | Added 2 OK. **Cannot edit or delete a property.** |
| 2.4 | Many contacts, tied to specific properties | Yes | Yes, "Scope to properties" checkboxes | ⚠️ | Works. **Cannot edit or delete a contact.** Scope checkboxes are announced by ID (accessibility). |
| 2.5 | Billing contact (e.g. accounts payable) gets invoices | "Billing contact" tag on contact; payment terms (Net 30) on client | "Billing" checkbox on contact | ⚠️ | No payment terms. Check invoice uses billing contact in section 7. |
| 2.6 | Client page: work overview, notes, files | Create button (quote/job/invoice for this client), edit, Communication and Files tabs, lifetime value / balance, tags, notes, last communication | Details, properties, contacts only | ❌ | **Cannot edit the customer at all.** No work overview, notes panel, files, balance, or create-from-client. |

## 3. Requests (service requests)
| 3.1 | Request list + statuses | Overview card (needs approval/new/assessment complete/overdue/unscheduled), stats, status + date filters, search, sortable table | Simple list of incoming web-form requests | ⚠️ | No filters, search or stats. Page is called "Service Requests" (sidebar says "Requests"). |
| 3.2 | New request (internal + public request form) | "New Request" button: client, title, service details, availability, images, on-site assessment, line items, notes | Public /request-service form only (name, email, phone, address, description) | ❌ | **No way for the office to log a phone-in request.** Public form submitted OK and landed in the list. |
| 3.3 | Convert request → quote / job | Convert to quote, job, or schedule an assessment | Convert to Job only (new or existing customer/property, title, type); also Mark Reviewed / Mark Spam | ⚠️ | Convert to job works (created customer + property + job). **No convert to quote, no assessment visit.** |

## 4. Quotes
| 4.1 | Quote list + statuses | Overview, conversion rate, sent/converted stats, status/date/salesperson filters, search | Plain list | ⚠️ | No filters or search. |
| 4.2 | New quote (from template or blank) | Title, client, quote #, salesperson, intro, line items with images and optional items, discount, tax, deposit, client message, contract/disclaimer, notes | Customer, property, notes, expiry; line items added after saving | ⚠️ | **No title, quote number, salesperson, tax, discount, templates.** |
| 4.3 | Line items from products & services, stock on hand (green count / red zero) | Product/service picker (no stock shown) | Catalog picker shows "5 in stock" badge, fills description and price | ✅ | Meeting requirement met. 5 units showed amber "low stock", not green (threshold setting). **Line items can't be edited or removed.** |
| 4.4 | Send / approve / convert to job | Send by email/text, client approves online, Convert to Job button top-right, More menu (PDF, copy, etc.) | Manual status dropdown; Convert to Job appears once Accepted | ⚠️ | Convert works (lines carried over). **No send/email, no PDF, no preview.** Converted job is titled "Converted from quote". |

## 5. Jobs and visits
| 5.1 | Job list + statuses | Overview, filters (status, type, date), search, job # | Plain table: title, customer, property, type, status, priority | ⚠️ | No filters, search or job numbers. |
| 5.2 | New job: client, property, dates/time range, parts, team | One-off/recurring, visits with date/time/team, visit instructions, checklists, line items with cost + price, discount, tax, invoice reminder | Customer, property, title, type, priority, description, start/end; team + line items added after saving | ⚠️ | No recurring jobs, no team on create, no tax/discount. Works. |
| 5.3 | Email customer the scheduled dates | Yes (visit reminders, confirmations) | None | ❌ | |
| 5.4 | Visits: create, assign, complete | Visits with team, complete checkbox | "Scheduling" section: pick techs + start/end → visit row, Remove | ⚠️ | Visit created at correct Eastern time. **Bug: job still shows "Scheduled: —" and status "New" after a visit is booked.** No way to mark a visit complete from the job page. |
| 5.5 | Job Labor section (clocked time + cost per tech) | Labour section with hours and cost | "Time Tracking": clock in/out, live timer, break minutes, billable, notes | ⚠️ | Clock in/out works, Eastern times correct. **No labour cost** (meeting asked for cost per tech from pay, tool allowance, etc.). Clocks in as the logged-in user only. |
| 5.6 | Expenses: receipt photo attached to job | Expenses page + job expenses | Attachments allow Before/After Photo, Signature, Document; no Receipt/expense amount | ❌ | No Expenses feature. |
| 5.7 | Job files/photos with notes and @mentions | Notes with attachments and @mentions | Notes (author + time) and Attachments (file + category) | ⚠️ | Note added OK. No @mentions/notifications. Upload not tested (needs a file). |
| 5.8 | Visit: address → Google Maps, "On My Way", start visit, timer | Yes (mobile app) | My Visits has a Google Maps button (code); no "On My Way" message | ⚠️ | Needs a test as Chad Tech on a phone-size screen. |

## 6. Schedule
| 6.1 | Day view: techs grouped by crew down the left | Day view with team rows | No Day view | ❌ | |
| 6.2 | Week view keeps techs down the left (Jobber gap to fix) | Week view is time-grid only; technicians lost (confirmed) | Technicians down the left, days across | ✅ | Meeting requirement met. Techs are a flat list, **not grouped by crew** (only a Depot filter). Visits show title only, no time. |
| 6.3 | Month view keeps techs down the left (Jobber gap to fix) | Month calendar, no techs | Technicians down the left, 1–31 across (scrolls sideways) | ✅ | Same crew-grouping gap. |
| 6.4 | Drag to reschedule / assign | Yes; also Today, Find a Time, Type/Team/Status filters | No drag, no Today button, Week/Month only | ❌ | |
| 6.5 | Unassigned / unscheduled work | "Anytime" row and unscheduled list | Not shown | ❌ | |

## 7. Invoices and payments
| 7.1 | Invoice list + statuses | Overview, filters, search, invoice #, due date, balance | Job, customer, status, total; developer note at top ("QBO is the accounting source of truth once sync exists…") | ❌ | **No invoice page at all** — rows link to the job. No invoice #, due date, line items, PDF, send. |
| 7.2 | Create invoice from job (on completion / progress billing) | Yes, with payment schedule/deposits | "Create Invoice ($390.00)" on job, then status dropdown | ⚠️ | Works. Job flips to "Invoiced" while the invoice is a Draft — ~~same as Jobber (archives the job), so kept~~ corrected 2027-01-01, see bug 2 below. No progress billing. |
| 7.3 | Push to QuickBooks; paid status syncs back (two-way) | One-way push (the gap) | Not built: only products/stock sync with QuickBooks | ❌ | **Top meeting requirement still missing** (customers and invoices to QuickBooks; paid status back). Can't test locally without a sandbox connection. |
| 7.4 | Payment links | Client hub payments | None | ❌ | Meeting: Stripe or QuickBooks payment links — not decided yet. |

## 8. Products & services / inventory
| 8.1 | List uses QuickBooks types (service, inventory, non-inventory, bundle) | Pricebook | Inventory page: Inventory / Non-inventory / Service tabs; cost, margin, price, stock, location | ⚠️ | **No Bundle type.** New Item page says items "stay in this app only" but the list says changes "are sent straight away" to QuickBooks — contradictory. |
| 8.2 | Stock levels from QuickBooks | n/a | Two-way item sync + webhook for stock moves; sync settings; never deletes | ⚠️ | Needs a sandbox connection to test. Invoicing 2 units locally didn't reduce stock (expected until QuickBooks syncs). |
| 8.3 | Stock report | n/a | Inventory list only; no report/export | ❌ | Meeting asked for a stock report. |

## 9. Timesheets
| 9.1 | Clock in / out for the day | Day/Week timesheet per person, clock in from anywhere | Clock in only on a job page; "My time" lists entries | ❌ | No general clock in for the day. |
| 9.2 | Job timer start/stop | Yes | Clock In/Out on job with live timer, break minutes, billable | ✅ | Eastern times correct. |
| 9.3 | Time categories (driving, supplies, break) | Yes | Break minutes only | ❌ | |
| 9.4 | Manager clocks in for their team | Yes, team view | No | ❌ | Timesheets show only "My time"; no team day view or editing others' entries. |
| 9.5 | Approve timesheets / pay periods / export | Approve timesheets, Confirm payroll, Pay period tabs | Pay period page (per-member hours/breaks, approve at period end, ••• menu), payroll frequency setting | ✅ | Approval only possible after period ends (Dec 15) — not tested. |

## 10. Team and permissions
| 10.1 | Manage Team: add/edit users | Yes | Add works (name, email, phone, password, role, home depot) | ⚠️ | **Can't open, edit or deactivate a team member.** Seeded admin is named "Admin", not Connor Morley. |
| 10.2 | Roles: field crew, senior field crew, crew lead, manager, admin, custom | 6 levels incl. custom | Admin, Field Tech, Manager, Office/Dispatcher | ⚠️ | No senior field crew, crew lead, or custom roles; no page to manage roles/permissions. |
| 10.3 | Crews (Charlotte, Raleigh, Sofia) | Crews in schedule | Depots (offices/vans) act as home base; no crews | ⚠️ | Schedule can filter by depot but can't group by crew; Sofia special-job crew has no home. |

## 11. Settings
| 11.1 | Company settings | Yes | Name, phone, website, email, address | ✅ | |
| 11.2 | QuickBooks connection, sync settings; disconnect keeps data | n/a | Connect (sandbox), item types to import, sync now; text says sync never deletes | ⚠️ | Not connected locally, so untested. |
| 11.3 | Timesheet settings | Yes | Payroll frequency + start date | ✅ | |
| 11.4 | Offline settings | n/a | Days before/after, refresh minutes, include phone numbers | ✅ | Offline behaviour itself not tested. |
| 11.5 | Backups | n/a | Back Up Now made a backup (37 records, 3.6 KB) with Download | ✅ | |
| 11.6 | Danger zone: typed phrase + password | n/a | Delete all inventory needs "DELETE ALL INVENTORY" + password | ✅ | Not clicked. |

## Not in scope yet (per meeting)
Marketing / all-contacts email, two-way texting, client hub, AI receptionist, pipeline, insights, supplier price checks.

## Findings, in suggested priority order

Tested 11 Dec 2026 at desktop width (1280×800). Jobber was only looked at; nothing was changed there.

### Bugs (wrong behaviour in what exists)
1. Booking a visit doesn't update the job: "Scheduled" stays "—" and status stays "New" (5.4). **Fixed** — branch `claude/job-schedule-status`.
2. ~~Creating an invoice sets the job to "Invoiced" while the invoice is still a Draft (7.2).~~ **Not a bug:** Jobber does the same (the job behind its draft invoice #2375 is already Archived). The invoice carries its own status. **Corrected 2027-01-01:** that job had been closed. In Jobber an invoice doesn't finish a job: 40 copied jobs had more visits after their invoice and were only completed after those. An unfinished job now stays open when it's invoiced, and is archived once it's completed too.
3. Inventory pages contradict each other about QuickBooks sync ("stay in this app only" vs "sent straight away") (8.1). **Fixed** — branch `claude/inventory-sync-wording`.
4. Home page is the developer placeholder; Invoices page shows a developer note (1.1, 7.1). **Fixed** — branch `claude/home-and-invoices-placeholders` (Jobber-style greeting, Workflow cards, today's visits).
5. Quote → job creates a job called "Converted from quote" (quotes have no title) (4.4). **Fixed** — branch `claude/quote-title` (adds a database column).

### Meeting requirements still missing
6. Two-way QuickBooks sync for customers and invoices (paid status back) — the main reason for the switch (7.3).
7. Labour cost on jobs (5.5); expenses with receipt photos (5.6).
8. Schedule grouped by crew, plus a Day view (6.1–6.3, 10.3).
9. Timesheets: clock in for the day, time categories, managers clocking in their team (9.1, 9.3, 9.4).
10. Stock report (8.3); Bundle item type (8.1).
11. Role levels from Jobber (senior field crew, crew lead, custom) (10.2).

### Can't edit or remove things after creating them
12. Customers, properties, contacts, team members, quote/job line items — no edit or delete anywhere (2.3, 2.4, 2.6, 4.3, 10.1).

### Jobber layout and flow gaps
13. Desktop Create menu (Client, Request, Quote, Job, Invoice) at top of sidebar (1.4).
14. ~~Rename "Customers" to "Clients"~~ — no: Stone Systems keeps "Customers" (Connor, 11 Dec).
15. Internal New Request form; convert request to quote (3.2, 3.3).
16. Invoice detail page with number, due date, line items, PDF, send (7.1).
17. Quote title, number, tax, discount, send/PDF (4.2, 4.4).
18. Client page: work overview, notes, files, balance, create-from-client (2.6).
19. Filters, search and stats on list pages (2.1, 3.1, 4.1, 5.1).
20. Schedule: drag to reschedule, Today button, unscheduled work (6.4, 6.5).

### Already better than Jobber
- Week and month schedule keep technicians down the left (Jobber loses them — confirmed in Connor's account).
- Stock on hand shown when adding catalog items to quotes and jobs.
- Contacts can be scoped to specific properties.
- All times shown in Eastern time correctly.

### Not tested yet
- Anything needing a QuickBooks sandbox connection.
- File/photo upload on jobs; offline mode on a phone; approving a pay period (opens Dec 15).
- Logging in as a Field Tech to check what they can and can't see.
