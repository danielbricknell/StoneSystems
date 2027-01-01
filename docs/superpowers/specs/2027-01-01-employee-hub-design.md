# Employee Hub: design

> **Changed 2027-01-01 (Connor):** the hub is open to everyone from now on, not only after the switch-over: only a few people
> have a login until the team leaves Jobber. Settings can still close it. This replaces "administrators only" below.

Another person working for Daniel built "Stone Employee Hub", a single HTML page hosted on Claude. Connor, 1 Jan 2027:
move all of it into Stone Systems as another item in the sidebar, without duplicating anything the app already has.

**Status:** approved by Connor, 1 Jan 2027.

**Goal:** crew see their tasks, truck supplies and tools, sign company tools out, and ask for things they need, in the
app they already use and with the login they already have. Managers see and run all of it for everyone.

**It would be a failure if** there were two lists of people, trucks, offices or products to keep up to date, if a truck
count changed stock in QuickBooks, or if anything entered in the old hub were lost.

## Approaches

1. **One Employee Hub item, built on the app's own records (chosen by Connor).** Everything is in one place, as now.
2. Spread it over existing pages (supplies and tools on each vehicle in Offices, tasks on Home). No new section, but
   crew would look in several places, and most can't open Offices.
3. Embed the page, or copy it unchanged. Ruled out: its logins and saving only work on Claude, and a copy would bring
   its own team and trucks.

## One list of each thing

| In the old hub | In Stone Systems |
| --- | --- |
| People tab, "waiting to be added", names, admin levels | Manage Team. The tab goes. Everyone active has the hub |
| A person's truck | A vehicle in Offices, and the person assigned to it |
| Charlotte / Raleigh | The offices in Offices |
| Supply names | Products & Services items. A name can be typed when there's no item for it |
| Requests | Called **Team Needs**, because Requests already means customer requests |

These are the same records, so there's nothing to sync. Renaming an item or office, or giving a vehicle to someone else,
shows in the hub straight away.

## What it does

**Employee Hub** is in the sidebar after Timesheets, and under More on phones. Everyone signed in can open it. It uses
the app's own look, not the old page's. Until the switch-over only administrators see it (see Settings). Each tab has its own address, and the top always shows how many tasks are due
today and overdue, and how many supplies are low.

```
Employee Hub                        Showing: [Me        v]   <- managers only
 2 due today    1 overdue    3 low on stock

 Tasks | Truck Supplies | Tools | Company Tools | Things I Need | Team Needs (4) | Team
```

With someone else chosen in "Showing", Tasks, Truck Supplies and Tools show that person's.

**Team** (managers) lists everyone active with their open, due today and overdue tasks and low supplies, and opens that
person's lists. It's only an overview, as on the old People tab: people are still added and changed in Manage Team.

### Tasks

- A task has a title, due date, notes, an optional checklist, and repeats never, weekly or monthly. Grouped as Overdue,
  Today, Next 7 days, Later and Completed (the last 15 one-time tasks), with a filter by how often they repeat.
- Ticking a repeating task moves it to its next date after today. Monthly tasks keep their day of the month (the 31st
  becomes the last day of a shorter month). Undo is offered after ticking.
- A checklist can be saved part done. Finishing it records how many were ticked, which weren't, and any problems typed
  in. The task then shows its last check, in red if something was missed or reported.
- **Every finished check is kept**, with its title, person, truck and date, even if the task is deleted later. The old
  hub only kept the latest. "Past checks" on the Tasks tab lists them: a person sees their own, managers see everyone's.
- Everyone can add, edit and delete their own tasks. Managers can do it for anyone, give a task to everyone at once, or
  move one to someone else. A task set by a manager, or an automatic one, can be ticked but not changed by its owner.

**Automatic tasks** (a button on the Tasks tab, managers only) go on people's lists by themselves, including people added later. Each has
a title, weekly or monthly, a day of the month, notes, and a checklist that is either typed or "the tools in their
truck". Each goes to **everyone** or only to **people with a truck**. Changing one changes everyone's copy. Removing one
takes its unfinished copies off everyone's list; finished checks are kept.

- The first due date is the next time the chosen day comes round, or a week ahead if weekly.
- A person has at most one copy of each. Someone who no longer has a truck doesn't see the truck ones, and gets the same
  copy back if they have one again.
- The tools checklist always matches the truck's current tools. Someone with two vehicles has one checklist covering
  both, grouped by truck.
- No copies are made until the hub is opened to everyone.

### Truck Supplies

- Each supply on a truck has a count, an "alert below" level and an optional unit. It's low when the count is less than
  that level. Low ones come first, in red.
- Crew change counts on their own truck with plus, minus or by typing a number. Two people tapping at once must both
  count. Managers also add, edit, remove, add to all trucks, and copy a supply to chosen trucks (skipping those that
  have it).
- Adding one searches Products & Services (active items, no services or bundles). An item can be on a truck only once.
- **Request restocking** adds one need per low supply to Things I Need: enough to reach the alert level, urgent if the
  count is 0, otherwise this week. The need
  belongs to whoever asked and also records the truck. A supply with an open restock need shows "restock requested" to
  whoever has the truck, even a new driver, and isn't asked for twice.

### Tools

- The tools kept in the person's truck, each with a number and description. Crew can look; managers add, edit, move to
  another truck and remove. Numbers can be filled in automatically (the highest plus one, three digits) and are used
  only once per truck.
- Numbers show with the truck's prefix, like "AB-014". The prefix is a new field on the vehicle in Offices, suggested
  from its driver's initials. It belongs to the truck, so labels on tools stay right when the driver changes.
- Company tools that person has signed out are listed above, with Sign in.

### Company Tools

- Shared tools, each with a unique number, a description and the office it belongs to. Everyone sees all of them, who
  has each and since when. Search, and filter by office, available, signed out or person.
- Anyone can sign out an available tool and sign in one they have. If two people try at once, the second is told who
  has it. Managers can put any tool with anyone.
- The full history of who had it is kept.

### Things I Need and Team Needs

- Crew ask for something: what, type, how many, how soon (whenever, this week, urgent) and notes. They see its status
  and any reply, and can cancel it until someone acts on it.
- **Team Needs** (managers): everyone's, filtered by open or closed, person and type, most urgent first. They set the
  status (Requested, Ordered, Ready to pick up, Done, Declined), reply, or delete. Each shows who last changed the status
  and when.
- The tab and the sidebar item show how many are new. Opening the hub also shows a manager the new ones since they last
  looked, as the old popup did, remembered per person and not per browser.

## Rules

- **Truck counts never change Inventory stock or QuickBooks**, and a QuickBooks sync never changes truck counts.
  QuickBooks already lowers stock when an item is invoiced.
- **Managing** means administrators, or anyone with a new permission, "Manage everyone's Employee Hub". It's on in the
  Manager preset and off in the others. People who have the Manager preset today must get it, and still show as Manager.
  Every page and action checks it on the server.
- The hub never shows prices or costs, because most crew can't see them.
- **No truck:** Truck Supplies and Tools say that no truck is assigned and to ask the office. Someone with two vehicles
  chooses between them. A vehicle has one assigned person, as now. Managers can also choose a truck nobody is assigned to.
- Giving a vehicle to someone else takes its supplies and tools with it. Tasks and needs stay with the person.
- A vehicle that has supplies or tools can't be turned into an office, and an office with company tools can't become a
  vehicle.
- Removed tools are hidden, not deleted, so their history stays. Deleting a task, supply or need asks first.
- Deactivated people leave the choices, but their records stay. Company tools they have still show their name, until a
  manager signs them in.
- "Delete all inventory" in Settings leaves truck supplies alone: they keep their name and count as typed names.
- Dates are US Eastern. Buttons highlight on hover and are never underlined.
- The hub needs a signal, as the old one did. Offline working stays for My Visits only.

## Settings

New page, Settings > Employee Hub (administrators, like all Settings): **who can open the hub** (administrators only, the
default until the switch-over, or everyone), the "alert below" level a new supply starts with (5), the company
tool number prefix ("C-"), and the types of need (Supplies, Tool, Other). Statuses and how-soon choices stay in code, as
the app's other statuses do. Automatic tasks are kept in the hub instead, because managers can't open Settings.

## Data

New tables for tasks, automatic tasks, finished checks, truck supplies, tools, tool sign-outs and needs, and one optional
column on vehicles (the prefix). Nothing existing is removed. The nightly backup copies every table, so these are
included. Migrations run on the live database when a PR is merged.

## Moving the old hub's data

Once, at switch-over, after everything else is live:

1. Connor gets Editor access to the old page and confirms it's the latest version.
2. Its data is read into a file on this Mac, never into the repository, which is public.
3. Its people are matched to Manage Team, its trucks to vehicles and its supplies to Products & Services. Connor checks
   the matches. Missing people and vehicles are added in the app first. Supplies without a match keep their typed name.
4. A trial run on a local database shows what would be added and anything that doesn't fit, then it runs for real.
   Running it twice must not add anything twice.
5. Tasks, supplies, tools and needs of people who were taken off the old team are still stored there, and so may be an
   older shared truck list. These are looked for and listed, and Connor says where each goes. Anything not brought over
   stays in the file.
6. Everything else comes across: tasks with due dates and ticks, last checks, automatic tasks, supplies, tools, company tools
   with their history, and needs with replies. Counts on both sides are compared.
7. The hub is opened to everyone in Settings, and everyone stops using the old page that day. It's left as it is, not
   deleted.

Until then administrators only try the hub out. Anything they entered as a test is removed before the real copy, after
Connor has seen the list.

## Order of work

Each is its own PR, merged one at a time and seen only by administrators until the switch-over: (1) the hub, its permission, Tools and Company Tools,
(2) Truck Supplies, Things I Need and Team Needs, (3) Tasks and automatic tasks, (4) moving the data.

## Different from Jobber

Jobber has no such section. It does have tasks on its Schedule: look at them before building ours and match the wording
and fields where they overlap. If the Schedule gets tasks later, they must be these same tasks.

## Not included

- **Low-stock emails.** The app can't send email yet, and the live hub's alerts were never set up, so nothing is lost.
- Texts or phone notifications, tasks on the Schedule, purchase orders, and raising a count when a restock is done (the
  crew member updates it when they load the truck).

## Left to the builder

Table and column names, page addresses, layout details, and how the one-time copy is run.
