// Access for the off-site backup copy (scripts/backup-copy, docs/backups.md):
// a computer that saves each nightly backup somewhere outside Vercel. It has
// no login, so it sends BACKUP_COPY_KEY as a Bearer token. The key only opens
// /api/backup-copy, which can list and download backups and nothing else.
// While the key isn't set, those routes refuse everyone. Server-only.

import { createHash, timingSafeEqual } from "crypto";

// Shorter keys are treated as not set, so a placeholder can't open the routes.
const MIN_KEY_LENGTH = 32;

const digest = (value: string) => createHash("sha256").update(value).digest();

export function isBackupCopyRequest(request: Request): boolean {
  const key = process.env.BACKUP_COPY_KEY;
  if (!key || key.length < MIN_KEY_LENGTH) return false;
  const header = request.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(header), digest(`Bearer ${key}`));
}
