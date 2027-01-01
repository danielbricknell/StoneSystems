# Employee Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Employee Hub in the sidebar, in four PRs. This plan details the first: the hub itself, its permission and settings,
Tools and Company Tools. Each later part gets its own tasks here when it starts.

**Architecture:** Pages under `app/hub`, each a server page behind `pageHub()`. Naming and sign-out rules are plain
functions in `lib/tools.ts`; every change to a tool goes through `lib/tool-records.ts`, one at a time under a lock.
Trucks are vehicles in Offices and branches are offices, so the only new tables are `tools` and `tool_moves`.

**Tech Stack:** Next.js 14, React 18, Prisma 5, Postgres, `node:test` through tsx. No new packages.

**Spec:** `docs/superpowers/specs/2027-01-01-employee-hub-design.md`

## Global Constraints

- Work on `claude/employee-hub`, one PR per part, merged only with Connor's approval. Each has a migration: say so.
- This repository is public: no real names, tools or other data from the old hub in code, tests, docs or PRs.
- Dates through `lib/time.ts` (Eastern). Buttons highlight on hover, never underlined. "Customers", never "Clients".
- Until `hub.openToEveryone` is on, only administrators can open the hub. The server checks it on every page and action.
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

- [ ] Write the tests: `tidyNumber(" c-7 ")` is `"c-007"`, `tidyNumber("M18")` is `"M018"`, `nextNumber([])` is `"001"`,
      `nextNumber(["C-002", "C-014"], "C-")` is `"C-015"`, `nextNumber(["004", "12345678901"])` is `"005"`,
      `initialsOf("Mary-Ann o'Neil (truck 2)")` is `"MAO"`, `toolLabel("014", "AB")` is `"AB-014"`. Crew can take a free
      tool and return their own, and nothing else; managers can do any move.
- [ ] Run `npx tsx --test lib/tools.test.ts`: fails. Implement. Run again: passes. Commit.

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

- [ ] Test first: what both migrations give office staff reads as exactly `PRESETS.manager`; `isOn(crewLead, "hub")` is false.
- [ ] The migration only adds. People whose permissions are exactly the Manager preset get `hub: true`; anyone custom
      doesn't. Numbers are unique among active tools by index: per vehicle, and across company tools.
- [ ] Run the tests and the migration on the local database. Commit.

### Task 3: Changing tools

**Files:** Create `lib/tool-records.ts`, `lib/tool-records.test.ts` (uses the local database, as `lib/field-sync.test.ts` does)

**Interfaces, produces** (each returns a message to show, or null when it worked):
- `addTool(input: { depotId: string; company: boolean; number: string | null; description: string; holderId: string | null; by: string }): Promise<string | null>` blank number means the next one
- `changeTool(toolId: string, input: { depotId: string; number: string; description: string }): Promise<string | null>`
- `setToolActive(toolId: string, active: boolean): Promise<string | null>`
- `moveTool(toolId: string, to: string | null, by: { userId: string; manages: boolean }): Promise<string | null>`

- [ ] Tests: two sign-outs at once leave one holder, one history line and one message naming the holder; ten tools added
      at once with no number get ten different numbers; "7" is refused where "007" exists, but fine on another truck; a
      removed tool keeps its history and frees its number; a company tool can't go to a vehicle.
- [ ] Implement, run, commit.

### Task 4: Offices and Settings

**Files:** Modify `app/offices/actions.ts`, `app/offices/new/DepotForm.tsx`, `app/offices/[id]/page.tsx`,
`app/settings/actions.ts`, `components/SettingsNav.tsx`. Create `app/settings/hub/page.tsx`

- [ ] Vehicles get "Tool number prefix", filled in from the driver's initials on a new vehicle, only suggested on an existing one. Problems (prefix in use or not
      valid, type changed while it has tools) show in the form and keep what was typed.
- [ ] Settings > Employee Hub, under Team organization: who can open it, and the company tool prefix. Commit.

### Task 5: Pages

**Files:** Create `app/hub/layout.tsx`, `HubTabs.tsx`, `page.tsx`, `actions.ts`, `ToolForm.tsx`, `ToolHold.tsx`,
`tools/page.tsx`, `tools/[id]/page.tsx`, `company-tools/page.tsx`. Modify `components/nav-items.tsx`,
`components/SidebarNav.tsx`, `app/layout.tsx`, `app/more/page.tsx`, `app/globals.css`

- [ ] `groupsFor(access: Access, hub: boolean)`. Employee Hub comes after Timesheets.
- [ ] Tools: company tools this person has, then each of their trucks with its tools. Managers choose a person, or a truck
      with no driver. Company Tools: search, office, and available, signed out or one person; managers also see removed
      ones and can put them back.
- [ ] Rows are lists and not tables, so the Sign out button is on screen on a phone.
- [ ] A tool's own page (managers): edit, move, remove, and who has had it.
- [ ] Commit.

### Task 6: Check and PR

- [ ] Click every button as administrator, manager and crew, with the hub closed and open, on a computer and at phone width.
- [ ] One fresh reviewer on the whole branch; fix what's real.
- [ ] All tests, then the full build. Push, open the PR, open the preview for Connor.

## Parts 2 to 4

2. Truck Supplies, Things I Need, Team Needs, the sidebar count. Settings: starting alert level, types of need.
3. Tasks, checklists, past checks, automatic tasks, Team, and the figures at the top. Look at Jobber's tasks first.
4. Copying the old hub's data. Needs Editor access to it.

## Log
