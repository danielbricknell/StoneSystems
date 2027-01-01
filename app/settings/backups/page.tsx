import { BACKUP_LIMITS, getSetting } from "@/lib/settings";
import { getBackupStatus, listBackups } from "@/lib/backup";
import { DateWithTime } from "@/components/DateWithTime";
import { formatDateTime } from "@/lib/time";
import { backUpNow, saveBackupSettings } from "../actions";
import { pageAdmin } from "@/lib/permissions";

export const dynamic = "force-dynamic";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const ERRORS: Record<string, string> = {
  retention: `Not saved. Keep backups for ${BACKUP_LIMITS.retentionDays.min}–${BACKUP_LIMITS.retentionDays.max} days.`,
  backup: "The backup didn't finish. The reason is shown under Last backup.",
};

export default async function BackupsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const [settings, last, files] = await Promise.all([
    getSetting("backups"),
    getBackupStatus(),
    listBackups().catch(() => null),
  ]);
  const error = searchParams.error ? ERRORS[searchParams.error] : undefined;

  return (
    <>
      <div className="page-header">
        <h1>Backups</h1>
        <form action={backUpNow}>
          <button type="submit" className="btn">
            Back Up Now
          </button>
        </form>
      </div>

      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Backup settings saved.
        </p>
      )}
      {searchParams.backedUp && (
        <p className="notice notice-success" role="status">
          Backup made.
        </p>
      )}
      {error && (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
      )}

      <div className="card">
        <p className="section-title">Last backup</p>
        {!last ? (
          <p className="meta">No backup has been made yet.</p>
        ) : last.ok ? (
          <p>
            {formatDateTime(last.at)} ({last.trigger === "nightly" ? "nightly" : "made by hand"}):{" "}
            {last.rows?.toLocaleString("en-US")} records from {last.tables} tables, {formatSize(last.size ?? 0)}.
            {last.removed ? ` ${last.removed} older backup(s) removed.` : ""}
          </p>
        ) : (
          <p className="notice notice-danger">
            {formatDateTime(last.at)}: the backup failed. {last.message}
          </p>
        )}
        <p className="meta">
          Every night the whole database (customers, jobs, quotes, invoices, time, inventory, team and
          settings) is copied to the app&apos;s private file storage, separate from the database itself.
          Downloads are for admins only. Restoring a backup is done by your developer into a fresh
          database, so nothing is overwritten by accident.
        </p>
      </div>

      <div className="card">
        <p className="section-title">Settings</p>
        <form action={saveBackupSettings} className="stack">
          <label className="field-inline">
            <input type="checkbox" name="enabled" defaultChecked={settings.enabled} />
            Back up the database every night
          </label>
          <div className="field">
            <label htmlFor="retentionDays">Keep backups for (days)</label>
            <input
              id="retentionDays"
              name="retentionDays"
              type="number"
              min={BACKUP_LIMITS.retentionDays.min}
              max={BACKUP_LIMITS.retentionDays.max}
              step="1"
              required
              defaultValue={settings.retentionDays}
            />
          </div>
          <div>
            <button type="submit" className="btn">
              Save
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Saved backups</p>
        {files === null ? (
          <p className="notice notice-danger">The list of backups couldn&apos;t be loaded. Try again shortly.</p>
        ) : files.length === 0 ? (
          <p className="meta">No backups saved yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Made</th>
                <th>Size</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {files.map((file) => (
                <tr key={file.name}>
                  <td className="nowrap"><DateWithTime at={file.createdAt} /></td>
                  <td>{formatSize(file.size)}</td>
                  <td>
                    <a href={`/api/backups/${file.name}`} className="btn btn-secondary btn-small" download>
                      Download
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
        </table>
        )}
      </div>
    </>
  );
}
