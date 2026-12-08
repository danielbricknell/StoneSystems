# StoneSystems

## Git workflow (non-negotiable)

- ALWAYS work on a new branch. Never commit or push directly to `main`.
- Open a pull request for every change, however small.
- Never merge a pull request without Connor's explicit approval for that specific PR. Never enable auto-merge.

**Why:** pushes to `main` deploy straight to production (https://stone-systems.vercel.app).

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
