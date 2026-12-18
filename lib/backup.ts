// Nightly database backups (Settings → Backups).
//
// Neon's free plan can only roll the database back a few hours, so every
// night (Vercel Cron, see vercel.json) the app copies every table into one
// gzipped JSON file and keeps it in the project's private Vercel Blob store,
// outside Neon. Copies older than the retention set in Settings are removed
// after a new copy has been saved. Without a store connected (local
// preview, see lib/blob.ts) files go to .backups/ in the checkout instead.
//
// Restoring is done with scripts/restore-backup.ts into an empty database
// (see docs/backups.md). Server-only.

import { mkdir, readdir, readFile, stat, unlink, writeFile } from "fs/promises";
import path from "path";
import { gzipSync } from "zlib";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { blobStoreConfigured } from "./blob";
import { getSetting } from "./settings";
import { businessDateString, formatInZone } from "./time";

const BLOB_PREFIX = "backups/";
const LOCAL_DIR = path.join(process.cwd(), ".backups");
const NAME = /^stonesystems-\d{4}-\d{2}-\d{2}-\d{4}\.json\.gz$/;
const STATUS_KEY = "status.backup.last";
export const BACKUP_FORMAT = "stonesystems-backup";

const useBlob = blobStoreConfigured;

export type BackupFile = { name: string; size: number; createdAt: string };

export type BackupStatus = {
  at: string; // ISO time the attempt finished
  ok: boolean;
  trigger: "nightly" | "manual";
  name?: string;
  size?: number;
  tables?: number;
  rows?: number;
  removed?: number; // old copies deleted by the retention setting
  message?: string;
};

export function isBackupName(name: string): boolean {
  return NAME.test(name);
}

// "stonesystems-2026-12-11-0200.json.gz", in Eastern time.
function backupName(now: Date): string {
  const time = formatInZone(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(/\D/g, "");
  return `stonesystems-${businessDateString(now)}-${time}.json.gz`;
}

// Every table in the app's schema, read in one consistent snapshot. Each
// table's rows come back from Postgres as JSON text, so every column type
// (dates, decimals, enums, JSON) round-trips exactly through
// json_populate_recordset on restore.
async function dumpDatabase(): Promise<{ json: string; tables: number; rows: number }> {
  return prisma.$transaction(
    async (tx) => {
      const tables = await tx.$queryRaw<{ name: string }[]>`
        SELECT tablename AS name FROM pg_tables
        WHERE schemaname = current_schema() ORDER BY tablename`;
      const parts: string[] = [];
      let rows = 0;
      for (const { name } of tables) {
        const quoted = `"${name.replace(/"/g, '""')}"`;
        const [result] = await tx.$queryRawUnsafe<{ rows: string; count: number }[]>(
          `SELECT coalesce(json_agg(t), '[]'::json)::text AS rows, count(*)::int AS count FROM ${quoted} t`,
        );
        rows += result.count;
        parts.push(`${JSON.stringify(name)}:${result.rows}`);
      }
      const [migration] = await tx.$queryRaw<{ name: string | null }[]>`
        SELECT max(migration_name) AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL`;
      const header = JSON.stringify({
        format: BACKUP_FORMAT,
        version: 1,
        createdAt: new Date().toISOString(),
        lastMigration: migration?.name ?? null,
      });
      return { json: `${header.slice(0, -1)},"tables":{${parts.join(",")}}}`, tables: tables.length, rows };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000, maxWait: 20_000 },
  );
}

export async function listBackups(): Promise<BackupFile[]> {
  let files: BackupFile[] = [];
  if (useBlob()) {
    const { list } = await import("@vercel/blob");
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: BLOB_PREFIX, cursor });
      for (const blob of page.blobs) {
        const name = blob.pathname.slice(BLOB_PREFIX.length);
        if (isBackupName(name)) {
          files.push({ name, size: blob.size, createdAt: new Date(blob.uploadedAt).toISOString() });
        }
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  } else {
    const names = await readdir(LOCAL_DIR).catch(() => [] as string[]);
    files = await Promise.all(
      names.filter(isBackupName).map(async (name) => {
        const info = await stat(path.join(LOCAL_DIR, name));
        return { name, size: info.size, createdAt: info.mtime.toISOString() };
      }),
    );
  }
  return files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function deleteBackups(names: string[]) {
  if (names.length === 0) return;
  if (useBlob()) {
    const { del } = await import("@vercel/blob");
    await del(names.map((n) => `${BLOB_PREFIX}${n}`));
  } else {
    await Promise.all(names.map((n) => unlink(path.join(LOCAL_DIR, n))));
  }
}

/** A stored backup file for the admin download route; null if there's none. */
export async function readBackup(name: string): Promise<ReadableStream<Uint8Array> | Buffer | null> {
  if (!isBackupName(name)) return null;
  if (useBlob()) {
    const { get } = await import("@vercel/blob");
    const result = await get(`${BLOB_PREFIX}${name}`, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return result.stream;
  }
  return readFile(path.join(LOCAL_DIR, name)).catch(() => null);
}

export async function getBackupStatus(): Promise<BackupStatus | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: STATUS_KEY } });
  return (row?.value as BackupStatus | undefined) ?? null;
}

async function saveBackupStatus(status: BackupStatus, userId: string | null) {
  const value = status as unknown as object;
  await prisma.appSetting.upsert({
    where: { key: STATUS_KEY },
    create: { key: STATUS_KEY, value, updatedByUserId: userId },
    update: { value, updatedByUserId: userId },
  });
}

/**
 * Makes one backup, then removes copies older than the retention setting.
 * Old copies are only removed after the new one is safely stored, and the
 * newest copy is never removed.
 */
export async function runBackup(trigger: BackupStatus["trigger"], userId: string | null): Promise<BackupStatus> {
  const now = new Date();
  let status: BackupStatus;
  try {
    const settings = await getSetting("backups");
    const { json, tables, rows } = await dumpDatabase();
    const body = gzipSync(Buffer.from(json, "utf8"));
    const name = backupName(now);

    if (useBlob()) {
      const { put } = await import("@vercel/blob");
      await put(`${BLOB_PREFIX}${name}`, body, {
        access: "private",
        contentType: "application/gzip",
        allowOverwrite: true,
      });
    } else {
      await mkdir(LOCAL_DIR, { recursive: true });
      await writeFile(path.join(LOCAL_DIR, name), body);
    }

    const cutoff = now.getTime() - settings.retentionDays * 24 * 60 * 60 * 1000;
    const old = (await listBackups())
      .filter((f) => f.name !== name && new Date(f.createdAt).getTime() < cutoff)
      .map((f) => f.name);
    await deleteBackups(old);

    status = { at: new Date().toISOString(), ok: true, trigger, name, size: body.length, tables, rows, removed: old.length };
  } catch (err) {
    console.error("Database backup failed:", err);
    status = {
      at: new Date().toISOString(),
      ok: false,
      trigger,
      message: err instanceof Error ? err.message.slice(0, 500) : String(err).slice(0, 500),
    };
  }
  await saveBackupStatus(status, userId);
  return status;
}
