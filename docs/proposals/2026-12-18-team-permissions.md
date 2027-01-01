# Proposal: team permissions like Jobber's (18 Dec 2026)

**Status: the questions are answered from Jobber (1 Jan 2027, see below). Connor approved it, and it's built on branch `claude/team-permissions`.**

## How Jobber does it

Seen in Jobber under Settings > Manage Team > (a person) > Permissions.

- Permissions belong to **each person**, not to a shared role. You start from a **preset** and can then tick or untick
  individual permissions, which makes that person **Custom**.
- **Make administrator** is a separate switch: access to everything, including settings, billing and the team.
- The account **Owner** (Daniel) is an administrator who can't be removed.

Jobber's presets:

| Preset | Can do | Can't do |
| --- | --- | --- |
| **Field crew** | See their own schedule and mark work complete; start and stop timers; add notes and photos on their jobs | See anyone else's schedule; change their schedule; enter or edit time by hand; see prices or costs |
| **Senior field crew** | Everything Field crew can, plus: see customer files; see prices; create and edit customers, quotes, jobs and invoices; collect payments | Change anyone else's schedule; edit everyone's timesheets; reports |
| **Crew lead** | Everything Senior field crew can, plus: see and change everyone's schedule; add and edit everyone's time | Marketing; reports |
| **Manager** | Everything Crew lead can, plus: reports (marketing and pipeline, which we don't have) | Add or remove team members; change settings |
| **Administrator** | Everything | — |

The detailed permissions behind the presets (Jobber's "Custom" list):

| Area | Levels |
| --- | --- |
| Schedule | View own · View and complete own · Edit own · Edit everyone's · Edit and delete everyone's |
| Time | Start/stop own timers · Enter and edit own time · Manage everyone's timesheets and pay periods |
| Notes | Jobs and visits only · View all · View and edit all · View, edit and delete all |
| Files and photos | On/off: see all customer files |
| Expenses | Own · Everyone's |
| Show pricing | On/off (needed to edit quotes, invoices and line items) |
| Job costing | On/off (needs pricing, timesheets, expenses and jobs) |
| Customers and properties | Name and address only · Full info · Edit · Edit and delete |
| Requests, Quotes, Jobs, Invoices | Each: View · Create and edit · Create, edit and delete, plus "show in menu" |
| Payments | On/off: take payments (needs pricing and edit access) |
| Reports | On/off |

## How Stone Systems uses it (read in Jobber on 1 Jan 2027)

Manage Team only lists Owner, Admin or User. The real level is on each person's own page. No names here: this repository is public.

| Level in use | People with a seat | Without a seat |
| --- | --- | --- |
| Owner | 1 | |
| Administrator | 3 | |
| Manager preset, unchanged | 1 | |
| Custom: **crew who see prices** | 3 | 1 |
| Custom: **crew** | 8 | 14 |

Nobody has the Field crew, Senior field crew or Crew lead preset. The two Custom levels are:

| Area | Crew | Crew who see prices |
| --- | --- | --- |
| Schedule | View and complete their own | Same |
| Time | Track, enter and edit their own | Same |
| Notes | View and edit all | Same |
| Expenses | Their own | Same |
| Customers and properties | View full info | Same |
| Requests, Jobs | View only | Same |
| Show pricing | Off | **On** |
| Quotes, Invoices | Off | **View only** |
| In the menu | None of these | Customers, Requests, Quotes and Jobs (not Invoices) |
| All customer files, job costing, taking payments, customer messages, reports | Off | Off |

One person without a seat also has Requests off. Otherwise everyone on a level has exactly the same permissions.

There are three crews, two of them named after the offices. They group people; the permissions have no limit by crew or office.

## What StoneSystems had before

Four fixed roles shared by everyone in them: **Admin**, **Office/Dispatcher**, **Manager**, **Field Tech**. Most screens
check the role's name (about 55 checks for "Admin" or "Field Tech"), plus four coarse switches (see prices, edit jobs,
manage users, approve time). Office/Dispatcher and Manager behave almost the same.

## Proposal

1. **Copy Jobber's model:** each person gets a preset plus their own permission list, with Make administrator as a
   separate switch. Manage Team > (person) gets the same Permissions section as Jobber: the preset cards, then the
   detailed list.
2. **Presets:** Jobber's five (Field crew, Senior field crew, Crew lead, Manager, Administrator) plus Custom, with the
   same names and contents.
3. **Our extra areas**, with defaults per preset. Administrators can do all of it, and any of it can be turned on for one person:

   | Area | Field crew | Senior field crew | Crew lead | Manager |
   | --- | --- | --- | --- | --- |
   | Products & Services | Pick items on their jobs, no prices | Pick items, with prices | Pick items, with prices | Pick items, with prices |
   | Stock levels | See counts | See counts | See counts | See counts |
   | Offices | — | View | View | View and edit |
   | Payments page | — | — | — | — |
   | QuickBooks, Backups, Danger Zone, Billing settings | — | — | — | — |

4. **Moving people over:** give each person the permissions they have in Jobber now (the two Custom levels above, Manager or
   Administrator). Check the list with Connor before switching.
5. **Settings rule:** presets are fixed like Jobber's. Changing one person is done on their own page.
6. **Building it:** one PR with a migration that adds permissions per person and copies the current roles across.
   Every screen's check is replaced by a permission check, and Field crew testing is repeated for each preset.

## The four questions, answered from Jobber

1. **Should Manager see Payments and edit Products & Services?** No, as in Jobber: only administrators can open the
   [Payments page](https://help.getjobber.com/en/articles/payments-list-page-and-key-metrics/) and the
   [Pricebook](https://help.getjobber.com/en/articles/pricebook/). Managers can still take payments on quotes and invoices.
2. **Who can change stock counts?** Administrators. Jobber has no stock to compare with, so this follows its Pricebook. It's our choice,
   not something Jobber shows.
3. **Should Crew lead see profit?** Only prices. The Manager is the only one who isn't an administrator with job costing on; the three crew
   members who see prices don't have it.
4. **Limit people to one office's jobs?** No. Jobber has no such limit, and crew already see only their own schedule.

## As built

- Where it lives: `lib/permission-rules.ts` (the levels, presets and which permission needs which), `lib/permissions.ts` (the checks
  every page and action makes), and Manage Team > (a person) > Permissions.
- Permissions are read from the database on every request, so a change or a deactivation counts straight away.
- Nobody can change their own permissions, so there is always an administrator left.
- **What the migration does:** Admin becomes administrator; Manager and Office/Dispatcher get the Manager preset; everyone else gets
  the "crew" level in the table above. The old roles stay in the database, unused.
- **After it goes live:** in Manage Team, give the crew who see prices their extra permissions (Show pricing on; Quotes and Invoices view
  only; Customers, Requests, Quotes and Jobs in their menu), and check who should be Manager.
- Different from Jobber: Products & Services, stock counts and the Payments page can be turned on for one person without making them
  an administrator; the Inventory list can be seen by anyone with pricing, because it also shows stock counts.

## Pages in the sidebar (added 1 Jan 2027)

Connor asked for a permission per person for every page in the sidebar. Jobber has none for the schedule, time and
expenses, and no such pages as My Visits, Vendors or Employee Hub, so this goes further than Jobber:

- Schedule, Time tracking and Expenses can be "No access"; My Visits, Inventory, Vendors and Employee Hub are switches.
- "Pages in their menu" above the presets lists what the person's menu will have.
- As in Jobber, unticking "Show in their menu" for customers, requests, quotes, jobs or invoices only hides the page.
  "No access" also blocks it.

## Emails to customers, as set in Jobber

- Replies and notifications go to whoever sent the email. Jobber can also send them to one person or the company's email address.
- Visit and assessment reminders go by email 1 day before (2:30 PM) and 1 hour before.
