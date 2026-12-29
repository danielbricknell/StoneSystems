// Restores a Stone Systems backup (Settings → Backups → Download) into an
// EMPTY database. See docs/backups.md for the full steps.
//
//   DATABASE_URL="<empty database>" npx tsx scripts/restore-backup.ts stonesystems-2026-12-11-0200.json.gz
//
// Safety: it refuses to run unless every table in the target database is
// empty, so it can never overwrite live data. The target must already have
// the app's tables (run `npx prisma migrate deploy` against it first). It all
// happens in one transaction: if anything fails, nothing is written.

import { readFileSync } from "fs";
import { gunzipSync } from "zlib";
import { PrismaClient } from "@prisma/client";

type Backup = {
  format: string;
  version: number;
  createdAt: string;
  lastMigration: string | null;
  tables: Record<string, Record<string, unknown>[]>;
};

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: npx tsx scripts/restore-backup.ts <backup file .json.gz>");
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the empty database to restore into.");

  const raw = readFileSync(file);
  const backup = JSON.parse((file.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8")) as Backup;
  if (backup.format !== "stonesystems-backup" || backup.version !== 1) {
    throw new Error("That file isn't a Stone Systems backup.");
  }

  const target = new URL(process.env.DATABASE_URL);
  console.log(`Backup made ${backup.createdAt} (migration ${backup.lastMigration ?? "unknown"})`);
  console.log(`Restoring into ${target.host}${target.pathname}`);

  const prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  try {
    const tables = (
      await prisma.$queryRaw<{ name: string }[]>`
        SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema()`
    )
      .map((t) => t.name)
      .filter((t) => t !== "_prisma_migrations");
    if (tables.length === 0) throw new Error("The target has no tables. Run `npx prisma migrate deploy` against it first.");

    const [migration] = await prisma.$queryRaw<{ name: string | null }[]>`
      SELECT max(migration_name) AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL`;
    if (backup.lastMigration && (migration?.name ?? "") < backup.lastMigration) {
      throw new Error(`The target is on migration ${migration?.name}, older than the backup's ${backup.lastMigration}. Run \`npx prisma migrate deploy\` first.`);
    }

    for (const table of tables) {
      const [{ any }] = await prisma.$queryRawUnsafe<{ any: boolean }[]>(
        `SELECT EXISTS (SELECT 1 FROM ${q(table)}) AS any`,
      );
      if (any) throw new Error(`Table ${table} already has data. Restore only into an empty database.`);
    }

    // Backups from before an invoice could be for several jobs name one job on
    // the invoice itself, and get the customer and property from it.
    if (!backup.tables["_invoice_jobs"]) {
      const invoices = backup.tables["invoices"] ?? [];
      const jobs = new Map((backup.tables["jobs"] ?? []).map((job) => [job.id, job]));
      for (const invoice of invoices) {
        const job = jobs.get(invoice.job_id);
        invoice.customer_id = job?.customer_id;
        invoice.property_id = job?.property_id;
      }
      backup.tables["_invoice_jobs"] = invoices.map((invoice) => ({ A: invoice.id, B: invoice.job_id }));
    }

    // Parents before children, from the foreign keys.
    const fks = await prisma.$queryRaw<{ child: string; parent: string; column: string }[]>`
      SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent, a.attname AS column
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace`;
    const unquote = (n: string) => n.replace(/^"|"$/g, "").replace(/""/g, '"');
    const nullable = new Set(
      (
        await prisma.$queryRaw<{ t: string; c: string }[]>`
          SELECT table_name AS t, column_name AS c FROM information_schema.columns
          WHERE table_schema = current_schema() AND is_nullable = 'YES'`
      ).map((r) => `${r.t}.${r.c}`),
    );
    const links = fks.map((fk) => ({ child: unquote(fk.child), parent: unquote(fk.parent), column: fk.column }));

    // Parents go in before children. A link that can't be ordered that way
    // (a job's parent job, or users and depots pointing at each other) is
    // left empty on insert and filled in once every row exists.
    const deferred = new Map<string, Set<string>>(tables.map((t) => [t, new Set<string>()]));
    const isDeferred = (l: (typeof links)[number]) => deferred.get(l.child)!.has(l.column);
    for (const l of links) if (l.child === l.parent) deferred.get(l.child)!.add(l.column);
    const order: string[] = [];
    const placed = new Set<string>();
    while (order.length < tables.length) {
      const waitingOn = (t: string) =>
        links.filter((l) => l.child === t && !isDeferred(l) && !placed.has(l.parent));
      const next = tables.filter((t) => !placed.has(t) && waitingOn(t).length === 0);
      if (next.length === 0) {
        // Break a loop at a table whose blocking links are all optional.
        const breakable = tables.find(
          (t) => !placed.has(t) && waitingOn(t).every((l) => nullable.has(`${t}.${l.column}`)),
        );
        if (!breakable) throw new Error("Couldn't work out a table order (required circular foreign keys).");
        for (const l of waitingOn(breakable)) deferred.get(breakable)!.add(l.column);
        continue;
      }
      for (const t of next) {
        order.push(t);
        placed.add(t);
      }
    }

    const total = await prisma.$transaction(
      async (tx) => {
        let count = 0;
        const later: { table: string; columns: string[]; json: string }[] = [];
        for (const table of order) {
          const rows = backup.tables[table] ?? [];
          if (rows.length === 0) continue;
          const columns = (
            await tx.$queryRaw<{ name: string }[]>`
              SELECT column_name AS name FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = ${table}`
          ).map((c) => c.name);
          // Columns the backup has; any newer columns get their defaults.
          const present = columns.filter((c) => c in rows[0]);
          const held = present.filter((c) => deferred.get(table)!.has(c));
          const list = present.filter((c) => !held.includes(c)).map(q).join(", ");
          const json = JSON.stringify(rows);
          await tx.$executeRawUnsafe(
            `INSERT INTO ${q(table)} (${list}) SELECT ${list} FROM json_populate_recordset(NULL::${q(table)}, $1::json)`,
            json,
          );
          if (held.length > 0) later.push({ table, columns: held, json });
          count += rows.length;
          console.log(`  ${table}: ${rows.length}`);
        }
        for (const { table, columns, json } of later) {
          const keys = await tx.$queryRawUnsafe<{ name: string }[]>(
            `SELECT a.attname AS name FROM pg_index i
             JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
             WHERE i.indrelid = $1::regclass AND i.indisprimary`,
            q(table),
          );
          const match = keys.map((k) => `t.${q(k.name)} = r.${q(k.name)}`).join(" AND ");
          const set = columns.map((c) => `${q(c)} = r.${q(c)}`).join(", ");
          await tx.$executeRawUnsafe(
            `UPDATE ${q(table)} t SET ${set} FROM json_populate_recordset(NULL::${q(table)}, $1::json) r WHERE ${match}`,
            json,
          );
        }
        // Backups from before crew visits hold each visit's one person on the
        // visit itself.
        if (!backup.tables["appointment_team"]) {
          await tx.$executeRaw`
            INSERT INTO appointment_team (appointment_id, user_id)
            SELECT id, user_id FROM appointments WHERE user_id IS NOT NULL`;
        }
        // Keep any auto-numbered columns counting on from the restored rows.
        const serials = await tx.$queryRaw<{ table: string; column: string }[]>`
          SELECT table_name AS table, column_name AS column FROM information_schema.columns
          WHERE table_schema = current_schema() AND column_default LIKE 'nextval(%'`;
        for (const s of serials) {
          await tx.$executeRawUnsafe(
            `SELECT setval(pg_get_serial_sequence($1, $2), coalesce((SELECT max(${q(s.column)}) FROM ${q(s.table)}), 0) + 1, false)`,
            q(s.table),
            s.column,
          );
        }
        return count;
      },
      { timeout: 600_000, maxWait: 30_000 },
    );
    console.log(`Restored ${total} records into ${order.length} tables.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
