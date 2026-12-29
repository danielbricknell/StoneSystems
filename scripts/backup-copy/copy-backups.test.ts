// Run: npx tsx --test scripts/backup-copy/*.test.ts
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { isBackupCopyRequest } from "../../lib/backup-copy-auth";

const KEY = "k".repeat(40);
const SCRIPT = path.join(process.cwd(), "scripts/backup-copy/copy-backups.ts");
const backup = (note: string) => gzipSync(JSON.stringify({ format: "stonesystems-backup", note }));
const nameFor = (daysAgo: number) =>
  `stonesystems-${new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString("sv-SE")}-0200.json.gz`;

type Served = { name: string; size: number; body: Buffer };
const served = (name: string, body: Buffer, size = body.length): Served => ({ name, body, size });

// Runs the script against a stand-in for the app.
async function run(files: Served[], existing: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "backup-copy-"));
  const dest = path.join(dir, "dest");
  const state = path.join(dir, "state");
  mkdirSync(dest);
  for (const [name, text] of Object.entries(existing)) writeFileSync(path.join(dest, name), text);

  const server = createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${KEY}`) return res.writeHead(401).end();
    if (req.url === "/api/backup-copy") {
      return res.end(JSON.stringify({ files: files.map(({ name, size }) => ({ name, size })) }));
    }
    const file = files.find((f) => req.url === `/api/backup-copy/${f.name}`);
    return file ? res.end(file.body) : res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const start = (key = KEY) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        process.execPath,
        [SCRIPT],
        {
          env: {
            NODE_ENV: "test",
            PATH: process.env.PATH,
            BACKUP_APP_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
            BACKUP_DEST: dest,
            BACKUP_STATE: state,
            BACKUP_COPY_KEY: key,
            BACKUP_NOTIFY: "/usr/bin/true",
            BACKUP_WAIT_MS: "1",
          },
        },
        (err, stdout, stderr) => resolve({ code: err ? Number(err.code) : 0, out: stdout + stderr }),
      );
    });
  return { dest, state, start, close: () => server.close() };
}

test("copies every missing backup and leaves existing files alone", async () => {
  const [a, b, c] = [nameFor(2), nameFor(1), nameFor(0)];
  const job = await run([served(a, backup("a")), served(b, backup("b")), served(c, backup("c"))], {
    [a]: "already here",
    "notes.txt": "mine",
  });
  const { code, out } = await job.start();
  job.close();
  assert.equal(code, 0, out);
  assert.deepEqual(readdirSync(job.dest).sort(), ["notes.txt", a, b, c].sort());
  assert.equal(readFileSync(path.join(job.dest, a), "utf8"), "already here");
  assert.deepEqual(readFileSync(path.join(job.dest, c)), backup("c"));
  assert.ok(!existsSync(path.join(job.state, "last-warning")));
});

test("an incomplete or damaged file isn't saved, and the others still are", async () => {
  const [cut, bad, good] = [nameFor(2), nameFor(1), nameFor(0)];
  const job = await run([
    served(cut, backup("x"), 9999),
    served(bad, Buffer.from("not a backup")),
    served(good, backup("good")),
  ]);
  const { code } = await job.start();
  job.close();
  assert.equal(code, 1);
  assert.deepEqual(readdirSync(job.dest), [good]);
});

test("names that aren't backups are ignored", async () => {
  const job = await run([served("../evil.json.gz", backup("x")), served(nameFor(0), backup("ok"))]);
  await job.start();
  job.close();
  assert.deepEqual(readdirSync(job.dest), [nameFor(0)]);
});

test("warns once a day when backups stop arriving", async () => {
  const job = await run([], { [nameFor(3)]: "old" });
  const { out } = await job.start();
  assert.match(out, /WARNING: newest backup/);
  assert.ok(existsSync(path.join(job.state, "last-warning")));
  job.close();
});

test("a refused key is reported", async () => {
  const job = await run([served(nameFor(0), backup("x"))]);
  const { code, out } = await job.start("wrong");
  job.close();
  assert.equal(code, 1);
  assert.match(out, /answered 401/);
  assert.deepEqual(readdirSync(job.dest), []);
});

test("the app only accepts the exact key, and none while it isn't set", () => {
  const ask = (header?: string) =>
    isBackupCopyRequest(new Request("http://x", { headers: header ? { authorization: header } : {} }));
  delete process.env.BACKUP_COPY_KEY;
  assert.equal(ask("Bearer undefined"), false);
  assert.equal(ask("Bearer "), false);
  process.env.BACKUP_COPY_KEY = "short";
  assert.equal(ask("Bearer short"), false);
  process.env.BACKUP_COPY_KEY = KEY;
  assert.equal(ask(), false);
  assert.equal(ask(`Bearer ${KEY}x`), false);
  assert.equal(ask(`Bearer ${KEY}`), true);
});
