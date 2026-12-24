# Proposal: team permissions like Jobber's (18 Dec 2026)

**Status: draft for Connor and Daniel to review. Nothing is built yet.**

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

## What StoneSystems has now

Four fixed roles shared by everyone in them: **Admin**, **Office/Dispatcher**, **Manager**, **Field Tech**. Most screens
check the role's name (about 55 checks for "Admin" or "Field Tech"), plus four coarse switches (see prices, edit jobs,
manage users, approve time). Office/Dispatcher and Manager behave almost the same.

## Proposal

1. **Copy Jobber's model:** each person gets a preset plus their own permission list, with Make administrator as a
   separate switch. Manage Team > (person) gets the same Permissions section as Jobber: the preset cards, then the
   detailed list.
2. **Presets:** Jobber's five (Field crew, Senior field crew, Crew lead, Manager, Administrator) plus Custom, with the
   same names and contents.
3. **Our extra areas** (not in Jobber), with defaults per preset:

   | Area | Field crew | Senior field crew | Crew lead | Manager |
   | --- | --- | --- | --- | --- |
   | Products & Services (our Inventory) | Pick items on their jobs, no prices | View with prices | View with prices | View and edit |
   | Stock levels | See counts | See counts | See counts | See counts and adjust |
   | Offices | — | View | View | View and edit |
   | Payments page | — | Only if Payments is on | Only if Payments is on | View |
   | QuickBooks, Backups, Danger Zone, Billing settings | — | — | — | — (administrators only) |

4. **Moving people over:** Admin → Administrator; Field Tech → Field crew; Office/Dispatcher and Manager → Manager.
   Nobody loses access they have today; check the list before switching.
5. **Settings rule:** presets are fixed like Jobber's. Changing one person is done on their own page.
6. **Building it:** one PR with a migration that adds permissions per person and copies the current roles across.
   Every screen's check is replaced by a permission check, and Field crew testing is repeated for each preset.

## Questions for you

1. In the meeting, the Manager preset hid Payments, Bookkeeping and the Price Book, so Connor was made an
   administrator. Should our Manager see **Payments** and **edit Products & Services**? (Proposed: yes to both.)
2. Who should be able to **change stock counts** (they're written back to QuickBooks)? Proposed: Manager and
   administrators.
3. Should **Crew lead** see job costing (profit) or only prices? Jobber needs several permissions turned on together
   for job costing; proposed: Manager and above by default.
4. Do we need anything Jobber doesn't have, e.g. limiting someone to **one office's** jobs (Charlotte vs Raleigh)?
