// Saves every nightly backup the app has made to a folder on this Mac, such
// as one in Dropbox. launchd runs it every hour and after waking
// (install-mac.sh, docs/backups.md). It only ever adds files: nothing in the
// folder is changed or deleted. Runs on plain Node, with no packages.
//
//   BACKUP_APP_URL    the app, e.g. https://stone-systems.vercel.app
//   BACKUP_DEST       the folder to save into
//   BACKUP_STATE      where to remember when the last warning was shown
//   BACKUP_COPY_KEY   same value as the app's; read from the Mac's Keychain
//                     when not set

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const KEYCHAIN_SERVICE = "stonesystems-backup-copy";
const NAME = /^stonesystems-(\d{4}-\d{2}-\d{2})-\d{4}\.json\.gz$/;
const STALE_DAYS = 2;
const DAY_MS = 24 * 60 * 60 * 1000;
// Just after waking the network may not be back yet.
const TRIES = 5;
const WAIT_MS = Number(process.env.BACKUP_WAIT_MS ?? 15_000);
const TIMEOUT_MS = 120_000;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function log(message: string) {
  console.log(`${new Date().toLocaleString("sv-SE")} ${message}`);
}

function copyKey(): string {
  if (process.env.BACKUP_COPY_KEY) return process.env.BACKUP_COPY_KEY;
  return execFileSync("/usr/bin/security", ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

async function get(url: string, key: string): Promise<Buffer> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${key}` },
    redirect: "error", // never pass the key on to another address
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${new URL(url).pathname} answered ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function listFiles(app: string, key: string): Promise<{ name: string; size: number }[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      const { files } = JSON.parse((await get(`${app}/api/backup-copy`, key)).toString("utf8"));
      // Names become file paths here, so only exact backup names are accepted.
      return files.filter((file: { name: string }) => NAME.test(file.name));
    } catch (err) {
      if (attempt >= TRIES) throw err;
      await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
    }
  }
}

function checkComplete(name: string, body: Buffer, size: number) {
  if (body.length !== size) throw new Error(`${name} is incomplete (${body.length} of ${size} bytes)`);
  const backup = JSON.parse(gunzipSync(body).toString("utf8"));
  if (backup.format !== "stonesystems-backup") throw new Error(`${name} is not a Stone Systems backup`);
}

async function copyMissing(dest: string) {
  const app = required("BACKUP_APP_URL").replace(/\/$/, "");
  const key = copyKey();
  const missing = (await listFiles(app, key)).filter((file) => !existsSync(path.join(dest, file.name)));
  let failed = 0;
  for (const { name, size } of missing) {
    // One bad file mustn't hold up the others; it's tried again next hour.
    const part = path.join(dest, `.${name}.part`);
    try {
      const body = await get(`${app}/api/backup-copy/${name}`, key);
      checkComplete(name, body, size);
      // Written under another name first, so a half-written file never
      // looks like a backup.
      writeFileSync(part, body, { mode: 0o600 });
      renameSync(part, path.join(dest, name));
      log(`Copied ${name}`);
    } catch (err) {
      failed++;
      rmSync(part, { force: true });
      log(`ERROR: ${name} not copied: ${describe(err)}`);
    }
  }
  if (failed) process.exitCode = 1;
}

// Shows a Mac notification, at most once a day, when backups stop arriving.
function warnIfLate(dest: string, state: string) {
  const newest = readdirSync(dest)
    .map((name) => NAME.exec(name)?.[1])
    .filter((day): day is string => !!day)
    .sort()
    .at(-1);
  const today = new Date().toLocaleDateString("sv-SE");
  if (newest && Date.parse(today) - Date.parse(newest) < STALE_DAYS * DAY_MS) return;

  log(`WARNING: newest backup in the folder: ${newest ?? "none"}`);
  const marker = path.join(state, "last-warning");
  if (existsSync(marker) && readFileSync(marker, "utf8") === today) return;
  const text = `Newest copy: ${newest ?? "none"}. Ask Claude to check the backups.`;
  execFileSync(process.env.BACKUP_NOTIFY ?? "/usr/bin/osascript", [
    "-e",
    `display notification "${text}" with title "Stone Systems backup is late"`,
  ]);
  writeFileSync(marker, today);
}

function describe(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  return err.cause instanceof Error ? `${err.message} (${err.cause.message})` : err.message;
}

async function main() {
  const dest = required("BACKUP_DEST");
  const state = required("BACKUP_STATE");
  mkdirSync(dest, { recursive: true });
  mkdirSync(state, { recursive: true });
  try {
    await copyMissing(dest);
  } catch (err) {
    log(`ERROR: ${describe(err)}`);
    process.exitCode = 1;
  }
  warnIfLate(dest, state);
}

main().catch((err) => {
  log(`ERROR: ${describe(err)}`);
  process.exitCode = 1;
});
