# Jobber copy, step 1: plan and log

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development)
> to implement this plan task-by-task.

**Goal:** A test version of the app that copies team, customers, requests, quotes, jobs and visits from Jobber, and lists
the differences on an admin-only Testing page.

**Architecture:** One read-only Jobber client feeds a resumable copy that writes to the app's normal tables plus link
rows. Pure comparing functions run the app's own totals and status code against Jobber's stored answers and update
findings. Everything lives in `testing` folders and is switched off unless two markers are present.

**Tech stack:** Next.js 14, Prisma 5, Postgres, `node:test` through `tsx` (as existing tests). No new packages.

**Spec:** `docs/superpowers/specs/2026-12-29-jobber-copy-design.md`

Steps 2 to 4 (money and hours, real QuickBooks, sandbox trials) each get their own plan when the one before is live,
because what Jobber's API really returns will shape them.

## Global constraints
- Nothing is ever sent to Jobber. Only `lib/testing/jobber.ts` may contain a Jobber address.
- Off unless `TEST_VERSION=1` **and** the database marker are both present.
- New code only in `lib/testing/`, `app/testing/`, `app/api/testing/`, `components/testing/`. Hooks in existing files are
  marked `// TESTING`. Tables are named `testing_...`.
- Only additions in the migration. Flag it to Connor before pushing.
- Eastern time through `lib/time.ts`. "Customers", not "Clients". Buttons highlight on hover, never underlined.
- Real customer names, emails and phone numbers never go into tests, docs, commits or PRs.
- Full `npm run build` before every push. Merge only on Connor's say-so.

## Review focus
1. Test version switched on by mistake against the live database: must stay off (task 1).
2. A copy that stops halfway: nothing marked removed, no findings marked fixed (tasks 4 and 5).
3. A Jobber email that belongs to an existing user, the admin included: their role and password are untouched (task 4).
4. An all-day visit, or one across a clock change: right Eastern day (task 4).
5. Two copies started together: the second is refused, tokens are not refreshed twice (tasks 3 and 4).

## Tasks

### 1. Switch and tables
**Files:** `prisma/schema.prisma` and a migration `add_testing_tables`; `lib/testing/mode.ts` + test;
`scripts/testing-setup.ts`.

| Table | Holds |
|---|---|
| `testing_connections` | `system` (unique: `jobber`, later `qbo_real`), encrypted tokens, expiry times, account name |
| `testing_links` | `kind`, `external_id` (unique together), `local_id`, `data` (Jobber's record), `web_url`, `problem`, `seen_run_id`, `removed_at` |
| `testing_runs` | `status` (running, complete, failed), `stage`, `cursor`, `counts`, `error`, `started_at`, `finished_at` |
| `testing_findings` | `kind`, `external_id`, `field` (unique together), `label`, `theirs`, `ours`, `status`, `explained_theirs`, `explained_ours`, `first_seen`, `last_seen` |
| `testing_notes` | `finding_id`, `user_id`, `body`, `created_at` |

**Produces:** `isTestVersion(): Promise<boolean>`, `requireTestVersion(): Promise<void>` (404 when off),
`switchedOn(env: string | undefined, marker: unknown): boolean`.

- [ ] Test `switchedOn`: true only for `("1", true)`; false for `("1", null)`, `(undefined, true)`, `("0", true)`.
- [ ] Write it. The marker is the `app_settings` row `status.testVersion`.
- [ ] `testing-setup.ts` sets the marker and refuses when `customers` has any row or `TEST_VERSION` isn't `1`.
- [ ] Apply the migration to a throwaway database, check for drift, commit.

### 2. Guard rails in the existing app
**Files:** `app/layout.tsx` (banner), `lib/qbo.ts`, `middleware.ts`, `app/request-service/page.tsx` and its action,
`app/api/cron/db-backup/route.ts`, `lib/qbo-invoices.ts`, `lib/qbo-payments.ts`; `lib/testing/guards.ts` + test.

**Produces:** `sandboxOnly(isTest: boolean, environment: string): void` (throws);
`isCopied(kind: "customer" | "job" | "invoice", id: string): Promise<boolean>`.

- [ ] Test: `sandboxOnly(true, "production")` throws; `(true, "sandbox")` and `(false, "production")` don't.
- [ ] Call it in `qboFetch` and `completeConnection`.
- [ ] `pushInvoice`, `linkCustomer` and `pushPayment` return early or refuse for copied records. Test with a copied
      invoice and a stubbed `fetch`: no request is made.
- [ ] `/testing` and `/api/testing` are admin only in `middleware.ts`, except the scheduled route, which needs
      `CRON_SECRET` and is refused when that isn't set.
- [ ] Public request form and nightly backup are off in the test version. Banner on every page, sign-in included.
- [ ] With `TEST_VERSION` unset, click through home, an invoice and Settings: nothing has changed.

### 3. Reading Jobber
**Files:** `lib/testing/jobber.ts` + test; `app/api/testing/jobber/connect/route.ts`, `.../callback/route.ts`.

**Produces:** `jobberRead<T>(query: string, variables?: object): Promise<T>`, `assertReadOnly(query: string): void`,
`jobberConnected(): Promise<boolean>`, `disconnectJobber(): Promise<void>`.

- [ ] Test `assertReadOnly`: allows `query X { ... }` and `{ ... }`; refuses `mutation`, `subscription`, a mutation after
      a comment or a second operation in the same text, and `MUTATION` in any letter case. The word "mutation" inside a
      quoted value is allowed.
- [ ] Test `jobberRead` with a stubbed `fetch`: a refused query makes no request.
- [ ] Sign-in with a checked `state`, tokens encrypted with the existing `encryptToken`. Keys come from `JOBBER_CLIENT_ID`,
      `JOBBER_CLIENT_SECRET`, `JOBBER_REDIRECT_URI` and `JOBBER_API_VERSION`.
- [ ] One refresh at a time: lock the connection row, read it again, then refresh. Test: two calls with an expired token
      make one refresh.
- [ ] Too many requests: wait as long as Jobber's reply says, then try again, up to the time limit of the run.

**Stop here until Jobber is connected.** Then read the real field names from Jobber's schema, and record in the log
which of these exist: updated dates, time entries, expenses, payment schedules, tax rates.

### 4. Copying
**Files:** `lib/testing/map.ts` + test (pure), `lib/testing/copy.ts` + test; `app/api/testing/copy/route.ts`,
`app/api/testing/cron/route.ts`; `vercel.test.json`.

**Produces:** `startCopy(): Promise<{ runId: string } | "running">`, `continueCopy(runId: string, until: Date):
Promise<"more" | "complete" | "failed">`, and one `map...` function per kind that returns our fields or
`{ problem: string }`.

- [ ] Test the mappings with made-up records: line "NAME" + "text" becomes "NAME: text"; line total is quantity x price
      to the cent, ignoring Jobber's; an all-day visit becomes Anytime on the right Eastern day, also on 8 March and
      1 November 2026; no team becomes unassigned; a price with three decimals gives a problem note.
- [ ] Order: team, customers with contacts and properties, requests, quotes, jobs, visits. Each page is saved together
      with its cursor, so continuing never repeats or skips one.
- [ ] Matching is by `testing_links`, never by name. Team members match an existing user by email and leave that user
      unchanged; new ones get the Field Tech role, the first office and no password.
- [ ] Numbers are Jobber's. After a copy, move our number counters past the highest one.
- [ ] Only a complete run sets `removed_at` on links it didn't see.
- [ ] Test with fake Jobber pages on a throwaway database: run twice (same rows, nothing changed); stop after page 2 and
      continue; one record gone; two started together.
- [ ] `vercel.test.json` has the hourly schedule; `vercel.json` is untouched. The scheduled route checks the "how often"
      setting before copying.

### 5. Comparing
**Files:** `lib/testing/compare.ts` + test (pure), `lib/testing/findings.ts` + test.

**Produces:** `type Difference = { field: string; theirs: string; ours: string; missingFeature?: boolean }`,
`compareQuote`, `compareJob`, `compareVisit` (each returns `Difference[]`),
`nextFinding(existing: Finding | null, difference: Difference | null, runComplete: boolean): FindingChange | null`.

- [ ] Compare tests use the app's own `totalsFor`, `jobListStatus` and `visitIsLate`. Pin the known job: lines $2,589.00
      taxed and $1,250.00 untaxed at 7.25% give ours $4,026.70 against $4,026.71.
- [ ] Jobs whose status depends on invoices are not compared until step 2.
- [ ] `nextFinding` tests: new; unchanged; gone after a complete run becomes Fixed; gone after a failed run stays; back
      again reopens and keeps notes; Explained with the same numbers stays quiet; Explained with either number changed
      reopens.
- [ ] A failed or stuck run (no progress for 15 minutes) becomes an Error finding, cleared by the next complete run.

### 6. Testing page
**Files:** `app/testing/page.tsx`, `app/testing/[id]/page.tsx`, `app/testing/actions.ts`,
`app/testing/settings/page.tsx`, `components/testing/*`; hooks in `components/nav-items.tsx`,
`components/SidebarNav.tsx`, `app/more/page.tsx`, `app/globals.css`, and the customer, quote and job pages.

- [ ] "Testing" section last in the sidebar and on the phone's More page, for admins in the test version only.
- [ ] List with counts, filters by status and kind, search, last copy time, **Copy now** with progress.
- [ ] Row page: both versions side by side, notes, status, links to our record and Jobber's. Explained needs a note.
      Tick several rows and explain them together.
- [ ] **Report a problem:** what happened, which page, optional screenshot (existing file storage).
- [ ] Settings: how often to copy (default hourly), kinds to compare (default all), connect and disconnect Jobber.
- [ ] Copied records show "Copied from Jobber. Changes here are replaced at the next copy." with a link.

### 7. Prove it on real data
- [ ] Local throwaway database: full copy, then compare counts with Jobber's own (641 jobs on 29 Dec 2026).
- [ ] Check 20 records by eye against Jobber: 5 each of customers, quotes, jobs and visits. #790 is in the list.
- [ ] Copy again: nothing changes.
- [ ] Click-test every button, at computer and phone width, and as a non-admin (no Testing section, address refused).
- [ ] Full build, PR with the migration and settings listed, local preview open for Connor.
- [ ] After the merge and a successful live deploy: create the test site and its database, run the setup script, upload.
      Needs Vercel access and Connor's go-ahead.

## Waiting on
| What | Blocks |
|---|---|
| Daniel's OK to copy the data | Task 4 on real data, and 7 |
| Jobber Developer Center app, approved by an admin | End of task 3 onwards |
| Access to the Vercel account | The last line of task 7 only |

Tasks 1, 2, most of 3, and the pure parts of 5 can be built now.

## Log
- **2026-12-29** Design approved. Plan written.
