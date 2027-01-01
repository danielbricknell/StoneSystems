# Employee Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Employee Hub in the sidebar, in four PRs. Part 1 is the hub itself, its permission and settings,
Tools and Company Tools. Each later part gets its own tasks here when it starts.

**Architecture:** Pages under `app/hub`, each a server page behind `pageHub()`. Naming and sign-out rules are plain
functions in `lib/tools.ts`; every change to a tool goes through `lib/tool-records.ts`, one at a time under a lock.
Trucks are vehicles in Offices and branches are offices, so the only new tables are `tools` and `tool_moves`.

**Tech Stack:** Next.js 14, React 18, Prisma 5, Postgres, `node:test` through tsx. No new packages.

**Spec:** `docs/superpowers/specs/2027-01-01-employee-hub-design.md`

## Global Constraints

- One branch (`claude/employee-hub*`) and PR per part, merged only with Connor's approval. Each has a migration: say so.
- This repository is public: no real names, tools or other data from the old hub in code, tests, docs or PRs.
- Dates through `lib/time.ts` (Eastern). Buttons highlight on hover, never underlined. "Customers", never "Clients".
- Who can open the hub is a permission of each person in Manage Team, on by default (until `claude/page-permissions` it was the setting `hub.openToEveryone`). The server checks it on every page and action.
- No prices or costs anywhere in the hub. Nothing here touches Inventory stock or QuickBooks.

## Review Focus

- A tool numbered with a long serial number ("12345678901"): kept as typed, and ignored when working out the next number.
- Two people sign out the same tool at once: one gets it, the other is told who has it.
- The same number typed in another way ("7", "007", "c-7"): counts as the same number.
- A driver without a truck, or with two: a clear message, or both trucks listed.
- Two vehicles with the same prefix: refused, since their labels would be the same.

## Part 1: the hub, Tools and Company Tools

### Task 1: Tool rules

**Files:** Create `lib/tools.ts`, `lib/tools.test.ts`

**Interfaces, produces:**
- `tidyNumber(text: string): string` trims and pads the digits at the end to three
- `sameNumber(a: string, b: string): boolean` ignores case and padding
- `nextNumber(numbers: string[], prefix?: string): string` ignores runs of more than six digits
- `initialsOf(name: string): string` at most three letters
- `readPrefix(text: string | null): string | null | "invalid"` letters, digits and dashes, at most 5, upper case
- `toolLabel(number: string, prefix: string | null): string`
- `holdProblem(move: { holderId: string | null; to: string | null; by: string; manages: boolean }): "taken" | "not-yours" | null`

- [x] Write the tests: `tidyNumber(" c-7 ")` is `"c-007"`, `tidyNumber("M18")` is `"M018"`, `nextNumber([])` is `"001"`,
      `nextNumber(["C-002", "C-014"], "C-")` is `"C-015"`, `nextNumber(["004", "12345678901"])` is `"005"`,
      `initialsOf("Mary-Ann o'Neil (truck 2)")` is `"MAO"`, `toolLabel("014", "AB")` is `"AB-014"`. Crew can take a free
      tool and return their own, and nothing else; managers can do any move.
- [x] Run `npx tsx --test lib/tools.test.ts`: fails. Implement. Run again: passes. Commit.

### Task 2: Permission, settings and tables

**Files:** Modify `lib/permission-rules.ts`, `lib/permission-rules.test.ts`, `app/users/PermissionFields.tsx`,
`lib/settings.ts`, `prisma/schema.prisma`. Create `prisma/migrations/20270101210000_add_employee_hub_tools/migration.sql`, `lib/hub.ts`

**Interfaces, produces:**
- Switch `"hub"`, on in the Manager preset only
- Settings `"hub.openToEveryone"` (false) and `"hub.companyToolPrefix"` ("C-")
- Models `Tool` (`depotId`, `company`, `number`, `description`, `active`, `holderId`, `heldSince`) and `ToolMove`
  (`toolId`, `holderId`, `movedById`, `movedAt`); `Depot.toolPrefix`
- `hubIsOpenTo(access: Access): Promise<boolean>`, `managesHub(access: Access): boolean`,
  `pageHub(): Promise<Hub>`, `requireHub(): Promise<Hub>`, `requireHubManager(): Promise<Hub>` with
  `Hub = { userId: string; access: Access; manages: boolean }`
- `activePeople(): Promise<{ id: string; fullName: string }[]>`

- [x] Test first: what both migrations give office staff reads as exactly `PRESETS.manager`; `isOn(crewLead, "hub")` is false.
- [x] The migration only adds. People whose permissions are exactly the Manager preset get `hub: true`; anyone custom
      doesn't. Numbers are unique among active tools by index: per vehicle, and across company tools.
- [x] Run the tests and the migration on the local database. Commit.

### Task 3: Changing tools

**Files:** Create `lib/tool-records.ts`, `lib/tool-records.test.ts` (uses the local database, as `lib/field-sync.test.ts` does)

**Interfaces, produces** (each returns a message to show, or null when it worked):
- `addTool(input: { depotId: string; company: boolean; number: string | null; description: string; holderId: string | null; by: string }): Promise<string | null>` blank number means the next one
- `changeTool(toolId: string, input: { depotId: string; number: string; description: string }): Promise<string | null>`
- `setToolActive(toolId: string, active: boolean): Promise<string | null>`
- `moveTool(toolId: string, to: string | null, by: { userId: string; manages: boolean }): Promise<string | null>`

- [x] Tests: two sign-outs at once leave one holder, one history line and one message naming the holder; ten tools added
      at once with no number get ten different numbers; "7" is refused where "007" exists, but fine on another truck; a
      removed tool keeps its history and frees its number; a company tool can't go to a vehicle.
- [x] Implement, run, commit.

### Task 4: Offices and Settings

**Files:** Modify `app/offices/actions.ts`, `app/offices/new/DepotForm.tsx`, `app/offices/[id]/page.tsx`,
`app/settings/actions.ts`, `components/SettingsNav.tsx`. Create `app/settings/hub/page.tsx`

- [x] Vehicles get "Tool number prefix", filled in from the driver's initials on a new vehicle, only suggested on an existing one. Problems (prefix in use or not
      valid, type changed while it has tools) show in the form and keep what was typed.
- [x] Settings > Employee Hub, under Team organization: who can open it, and the company tool prefix. Commit.

### Task 5: Pages

**Files:** Create `app/hub/layout.tsx`, `HubTabs.tsx`, `page.tsx`, `actions.ts`, `ToolForm.tsx`, `ToolHold.tsx`,
`tools/page.tsx`, `tools/[id]/page.tsx`, `company-tools/page.tsx`. Modify `components/nav-items.tsx`,
`components/SidebarNav.tsx`, `app/layout.tsx`, `app/more/page.tsx`, `app/globals.css`

- [x] `groupsFor(access: Access, hub: boolean)`. Employee Hub comes after Timesheets.
- [x] Tools: company tools this person has, then each of their trucks with its tools. Managers choose a person, or a truck
      with no driver. Company Tools: search, office, and available, signed out or one person; managers also see removed
      ones and can put them back.
- [x] Rows are lists and not tables, so the Sign out button is on screen on a phone.
- [x] A tool's own page (managers): edit, move, remove, and who has had it.
- [x] Commit.

### Task 6: Check and PR

- [x] Click every button as administrator, manager and crew, with the hub closed and open, on a computer and at phone width.
- [x] One fresh reviewer on the whole branch; fix what's real.
- [x] All tests, then the full build. Push, open the PR, open the preview for Connor.

## Part 2: Truck Supplies, Things I Need and Team Needs

Branch `claude/employee-hub-supplies`. Tables `truck_supplies` and `needs`; `users.needs_seen_at`. Rules without a
database in `lib/supplies.ts` and `lib/needs.ts`; every change through `lib/supply-records.ts` and `lib/need-records.ts`.

**Decisions**

- Counts are whole numbers. A tap is sent as "one more" and not as the new count, so two people tapping both count.
- The list keeps its order while it's open, so a row doesn't move under someone's finger when it stops being low.
- A supply linked to a Products & Services item shows that item's name. Before "Delete all inventory", the names are
  written onto the supplies, which then stay as typed names.
- A restock need has no type: it's shown as "Truck restock", whatever the types in Settings are called.
- Cancel works while a need is still Requested. After that only a manager can change it.
- The "new since you last looked" box is remembered up to the newest need it showed, so one that arrives meanwhile isn't missed.
- The figures across the top come with part 3, when there are tasks to count. Truck Supplies shows how many are low.

**Review focus**

- Two taps at once; a tap that fails without signal says so and the count goes back.
- Crew changing a count, or asking for restocking, on a truck that isn't theirs, by calling the action directly: refused.
- Asking for restocking twice, or by the old and the new driver: one open need per supply. Reopening a second one: refused.
- The same supply typed in other capitals, or once typed and once as an item: one per truck.
- "Delete all inventory" with supplies on trucks: nothing on the trucks changes.

**Tasks**

- [x] Rules and records with their tests, the migration, and "Delete all inventory" keeping names
- [x] Settings (alert level 5, types of need), and a vehicle with supplies can't become an office
- [x] Truck Supplies: counts, add, edit, copy, remove, request restocking. "Showing" stays when moving between this and Tools
- [x] Things I Need, Team Needs, the box with new ones, the count on the tab, the sidebar and More
- [x] Click-test, review, tests, build, PR

## Part 3: Tasks, automatic tasks, Team and the figures

Branch `claude/employee-hub-tasks`. Tables `hub_tasks`, `auto_tasks` and `task_checks`. Rules without a database in
`lib/tasks.ts`; every change through `lib/task-records.ts`.

**Jobber's tasks** (New Task on its Schedule): client, Title, Instructions, start and end, Repeats (Never, Daily, "Weekly
on Saturday", "Monthly on the 2nd", custom), Assign. Ours use the same words: **Title, Instructions, Repeats, Assign**.
Ours have a due date and no time, no client, and a checklist, which Jobber's don't.

**Decisions**

- Someone's copy of an automatic task only holds their own part: due date, ticks, problems typed so far. Title,
  instructions, repeats and checklist are read from the automatic task, so a change reaches everyone by itself.
- Copies are made when someone's tasks are looked at, and for everyone when an automatic task is added. So a new person,
  or someone who has just been given a truck, gets them without anything running at night.
- When the day of an automatic monthly task changes, copies due later move to the new day; ones due today or overdue stay.
- Ticks are kept by what was ticked (the text, or the tool), not by position, so changing a checklist loses nothing else.
- Ticking sends the due date that was on the page. If the task has moved on meanwhile, nothing happens, so two taps or
  two people can't skip a week.
- Undo is shown for the last task you ticked, for 10 minutes. It takes back the finished check too. Opening a completed
  one-time task again later keeps its check.
- An edit sends that date too, so saving an old page can't undo a tick. A moved task starts fresh; its finished checks stay
  with who did them.
- "Everyone" means everyone active, the manager included.
- Figures (due today, overdue, low) are at the top of every tab for whoever is showing, except Team, which has them per person.

**Review focus**

- The 31st in shorter months, February, and back to the 31st. A weekly task overdue by several weeks: next date after today.
- Ticking twice at once; two people; finishing a checklist on an old page after the tools changed.
- Crew calling the actions directly on someone else's task, or changing one a manager set.
- No truck, two trucks, a truck without tools, a truck taken away and given back.
- A deleted task or automatic task: its finished checks stay.

**Tasks**

- [x] Rules and records with their tests, and the migration
- [x] Tasks: groups, filter, add (for anyone, or everyone), tick, undo, edit, delete, move
- [x] Checklists, and past checks
- [x] Automatic tasks
- [x] Team, and the figures on each tab
- [x] Click-test, review, tests, build, PR

## Part 4: copying the old hub's data (not needed)

Everything in the old hub was test data (Connor, 2027-01-01), so nothing was copied. The page built for it in PR #92
was removed again, unused, on branch `claude/page-permissions`.

## After part 4: who can open what

Branch `claude/page-permissions`. No migration, no new settings; the setting `hub.openToEveryone` is gone.

- Every page in the sidebar but Home is now a permission of each person, in Manage Team > (a person) > Permissions. New there: Employee Hub, My Visits,
  Inventory and Vendors, and "No access" for Schedule, Time tracking and Expenses. Testing stays for administrators.
- Without it a page isn't in the sidebar, the phone's tabs or More, and its address goes Home. What belongs to it goes
  too, such as Clock In and a job's expenses.
- Permissions saved before this have no value for the four new ones. Reading them gives what that person could open
  before, so nobody's menu changes. The one thing that closes: vendors were reachable by address, though not in the menu,
  for someone with only customers' names and addresses, or able to edit customers without having them in the menu.
- Anyone can still stop their own running timer after time tracking is taken away.
- Automatic tasks, and tasks for everyone, skip people who can't open the hub, and they can't be given one.
- Known and left as is: with the schedule but without jobs or requests, a visit on Home or Schedule still links to its
  job and ends up Home (as before); a change made offline that's refused after My Visits was turned off isn't shown.

## Log

**2027-01-01, Part 1 built and checked.**

- Clicked through on a local database with made-up people and trucks, as administrator, manager and crew, with the hub
  closed and open, at computer and phone width.
- Fixed after the click-test and the review: a manager is told when a tool changed hands while their page was open;
  numbering works with a prefix that ends in a digit; an existing vehicle's prefix is never filled in or changed by
  itself; the back link for a truck whose driver has left.
- Known and left as is: a truck tool taken off the list can't be put back from the page (company tools can); two
  vehicles saved in the same moment could both get the same prefix; in the list of who has a tool, arrow keys may save
  each name passed on some computers.
- `copy.test.ts` and `job-billing.test.ts` each need an empty database of their own. Run with the others on one
  database they fail, which says nothing about the code.

**2027-01-01, Part 2 built and checked.**

- Clicked through on a local database with made-up people, trucks and supplies, as administrator, manager and crew, at
  computer and phone width, including no signal while counting and "Delete all inventory".
- Fixed after the click-test and the review: "Mark ordered" on an old page no longer undoes what another manager did;
  an item made inactive in QuickBooks keeps its plain name on the trucks instead of "Name (deleted)"; a tap that
  couldn't be saved stays on screen while others are saving; deleting a request while its status is being changed gives
  a message, not an error page; the box with new requests names the truck and lists 5 at most.
- Known and left as is: Team Needs and Things I Need read every request and filter afterwards, fine at this size; the
  count of new requests isn't shown while the sidebar is collapsed.
- For part 4: managers who never looked get every copied request as new, so mark them seen when copying.
- Previews share their login on `localhost` with other previews, which can log you out. `127.0.0.1` doesn't.

**2027-01-01, Part 3 built and checked.**

- Clicked through on a local database with made-up people, trucks and tools, as manager and crew, at computer and phone
  width, including no signal while finishing a checklist and someone else finishing it meanwhile.
- Fixed after the click-test and the review: saving an edit from an old page no longer undoes a tick; two people on one
  checklist can't skip a week; no signal keeps what was typed in every hub form instead of showing an error page; a
  moved task no longer shows the last person's check; a tool added while someone has the checklist open isn't recorded
  as missed; a new due date on a completed task opens it again; the back button on the hub's pages looked broken.
- Known and left as is: changing the day of an automatic monthly task just after it was done can make it due twice that
  month, and changing it just before can make it skip to next month.

**2027-01-01, Part 4: the copying page built and checked.**

- Tried on a local database with the part of the real data that can be read without Editor access: 77 records, the same
  counts on both sides, and nothing added the second time.
- Fixed after the trial and the review: a taken number no longer shifts the numbers after it; a tool listed under two
  people doesn't stop the copy; people who were taken off the old team can be matched too; whatever can't be kept is
  listed; longer time limit.
- Known and left as is: requests made here before the newest copied one no longer pop up as new for managers. They're
  still in Team Needs.

**2027-01-01, a permission for every page built and checked.**

- Clicked through on a local database at computer and phone width: a manager with most pages turned off (menu, every
  address, Home, a job, a timer that was running), and a crew member before and after losing time tracking and the hub.
- Fixed after the review: Stop Timer in My Visits for someone who lost time tracking; links that only led Home; tasks
  given to people who can't open the hub.

**2027-01-01, emails about urgent requests built and checked** (branch `claude/urgent-need-emails`).

- `lib/need-alerts.ts` chooses who gets it; `lib/email.ts` sends it and links it to the requests. The migration lets an
  email have no customer and adds that link.
- Clicked through with a stand-in email service: an urgent request, a restock with two supplies at 0, one that isn't
  urgent (no email), sending turned off, and sending again after the answer got lost (one request).
- While sending is "Only to the test addresses", managers on that list get it and the others don't.
- Known and left as is: the person waits for the email service, at most 15 seconds, before "Request sent" shows.
