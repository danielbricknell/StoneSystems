# StoneSystems

## Meeting notes

- Planning meetings with Daniel live in `docs/meetings/` (start with `2026-12-08-custom-business-software-planning.md`: scope, Jobber gaps to fix, features to copy). Read them before planning a feature; add new meetings there as `YYYY-MM-DD-<topic>.md`.

## Git workflow (non-negotiable)

- ALWAYS work on a new branch. Never commit or push directly to `main`.
- Open a pull request for every change, however small.
- Never merge a pull request without Connor's explicit approval for that specific PR. Never enable auto-merge.

**Why:** pushes to `main` deploy straight to production (https://stone-systems.vercel.app).

## Follow Jobber (non-negotiable)

- This app replaces Jobber for Stone Systems. Wherever possible, copy how Jobber works: where things live, what buttons and menus do, what pages are called, and how flows behave (e.g. Settings and Manage Team sit behind the gear icon in the top-right corner, not in the sidebar).
- Before building or changing a feature, look at how Jobber does it (Connor's Jobber account at https://secure.getjobber.com, in the browser pane) and match it. Only differ where Stone Systems' needs (e.g. QuickBooks as the source of stock levels) or the other rules here require it, and say so in the PR.
- Don't copy Jobber's branding (logo, name, colours); match its behaviour and layout.
- Exception: Stone Systems says "Customers" everywhere Jobber says "Clients" (Connor, 2026-12-11).
- Every button (including links styled as buttons, menu items and row actions) must look and feel like Jobber's: on hover the button is highlighted (background or colour change), and its text is never underlined.

**Why:** the team already knows Jobber, so matching it makes the switch painless.

## Time zone (non-negotiable)

- Everything in the app uses US Eastern time (`America/New_York`: EST, or EDT during daylight saving): dates and times shown, what people type into date/time inputs, "today", week and month boundaries, and dates sent to QuickBooks. Vercel's servers run in UTC, so never rely on the server's time zone. Use the helpers in `lib/time.ts`, never bare `toLocaleString()`, `getHours()`, `setDate()` or `toISOString().slice(0, 10)`.
- The only exception is offline mode on a phone, which uses the phone's own time zone (usually Eastern, but not always).

**Why:** the business runs on Eastern time; dates must not shift by a day or show the wrong hour depending on where the code runs.

## Database changes

- `npm run build` runs `prisma migrate deploy`, so a Vercel build can apply migrations. Before pushing a branch that contains a migration, flag it to Connor: a preview build could change the live database if Preview shares it.

## Settings, not hard-coded values (non-negotiable)

- Any value the business might ever want to change (tax rates, markups, labour rates, sync schedules, which QuickBooks item types to import, low-stock thresholds, default durations, email/notification text, office/crew names, etc.) must be an option in the app's admin **Settings**, stored in the database with a sensible default, not hard-coded.
- Only technical constants (API URLs, token lifetimes, retry timing) may stay in code. Secrets (API keys, passwords) stay in environment variables, never in Settings or the database in plain text.
- Every PR description lists which values became settings.

**Why:** the business should be able to change how the software behaves without a code change.

## Never lose business data

- Disconnecting QuickBooks, or the connection dropping on its own, must never delete or change local data (inventory, customers, invoices, etc.). Synced data stays until someone deliberately removes it.
- Bulk deletes (e.g. "delete all inventory") live only in admin Settings behind a secure confirmation (typed phrase + the admin re-entering their password), never as a side effect of anything else.

## Testing and previews

- Click-test every affected button in a local preview with a real local database before saying a change works.
- For every PR, open the change in the local preview for Connor to review.
- Run the full `npm run build` locally before every push. Daniel must never receive a Vercel "deployment failed" email.
- Name branches `claude/*`: `vercel.json` tells Vercel to skip building them (they're previewed locally). `main` still builds and deploys on merge.
- Merge one PR at a time, and wait for its production deploy to succeed (`gh api repos/danielbricknell/StoneSystems/commits/<sha>/status`) before merging the next. Two merges seconds apart start two production builds at once, and both run `prisma migrate deploy` against the live database; on 2026-12-08 the second one failed and emailed Daniel.
