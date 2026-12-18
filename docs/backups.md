# Database backups

Neon's free plan can only roll the database back about 7 hours (its "restore window"). To cover anything noticed later than that, the app keeps its own nightly backups.

## How it works

- Every night at 07:00 UTC (2 AM EST / 3 AM EDT), Vercel Cron calls `/api/cron/db-backup` (see `vercel.json`).
- The route reads every table in one consistent snapshot and saves it as one gzipped JSON file, for example `stonesystems-2026-12-11-0200.json.gz` (named in Eastern time). The file goes into the project's **private Vercel Blob store** under `backups/`: the same store that holds job photos, and separate from Neon.
- Once the new file is saved, copies older than the retention setting are deleted. The newest copy is never deleted, and nothing is deleted if the backup fails.
- **Settings → Backups** (admins only) shows the last result, lets you change the settings, has **Back Up Now**, and lists the saved files with a Download button.
- The app uses the Blob store when Vercel gives it `BLOB_STORE_ID` (a store connected to the project, signing in automatically) or `BLOB_READ_WRITE_TOKEN` (an older connection). With neither (a local preview), files go to `.backups/` in the checkout instead. That folder is gitignored.

Settings (stored in `app_settings`, key `backups`):

| Setting | Default |
|---|---|
| Back up the database every night | on |
| Keep backups for (days) | 30 (1–365) |

A backup holds every customer, invoice and login (password hashes) in the database, so treat a downloaded file like the database itself.

## Restoring

The restore script only writes into an **empty** database, and it does everything in one transaction, so it can never overwrite or half-change live data.

1. **Make an empty database.** In the Neon console, create a new branch with no data (or a new database), and copy its **direct** (non-pooled) connection string.
2. **Create the tables:**
   ```bash
   DATABASE_URL="<new database>" DATABASE_URL_UNPOOLED="<new database>" npx prisma migrate deploy
   ```
3. **Download the backup** from Settings → Backups.
4. **Restore it:**
   ```bash
   DATABASE_URL="<new database>" npx tsx scripts/restore-backup.ts ~/Downloads/stonesystems-2026-12-11-0200.json.gz
   ```
   It prints each table and how many records it restored.
5. **Check the restored data**, for example by pointing a local preview at it. Then either switch the app over to it (set the Vercel `DATABASE_URL` / `DATABASE_URL_UNPOOLED` env vars to the new database and redeploy), or copy just the lost records across.

Notes:
- If the code has had migrations since the backup was made, that's fine: run the current migrations in step 2, and columns added since then get their defaults.
- Links that can't be restored in table order (a job's parent job, or users and depots pointing at each other) are filled in after every row exists.
