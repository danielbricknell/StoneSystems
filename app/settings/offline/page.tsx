import { getSetting, OFFLINE_LIMITS } from "@/lib/settings";
import { saveOfflineSettings } from "../actions";
import { pageAdmin } from "@/lib/permissions";

export default async function OfflineSettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const settings = await getSetting("offline.fieldWork");

  return (
    <>
      <div className="page-header">
        <h1>Offline Working</h1>
      </div>

      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Offline Working settings saved.
        </p>
      )}
      {searchParams.error && (
        <p className="notice notice-danger" role="status">
          Not saved. Days before today must be {OFFLINE_LIMITS.daysBack.min}–{OFFLINE_LIMITS.daysBack.max}, days
          after today {OFFLINE_LIMITS.daysAhead.min}–{OFFLINE_LIMITS.daysAhead.max}, and refresh every{" "}
          {OFFLINE_LIMITS.refreshMinutes.min}–{OFFLINE_LIMITS.refreshMinutes.max} minutes.
        </p>
      )}

      <div className="card">
        <p className="section-title">My Visits on the phone</p>
        <p className="meta">
          Each person&apos;s own visits are kept on their phone or computer, so <strong>My Visits</strong>{" "}
          still opens with no signal. Only their own visits in the days below are kept, and the copy is
          deleted when they log out.
        </p>
        <form action={saveOfflineSettings} className="stack">
          <label className="field-inline">
            <input type="checkbox" name="enabled" defaultChecked={settings.enabled} />
            Keep a copy of My Visits on each device for offline working
          </label>
          <div className="form-inline">
            <div className="field">
              <label htmlFor="daysBack">Days before today</label>
              <input
                id="daysBack"
                name="daysBack"
                type="number"
                min={OFFLINE_LIMITS.daysBack.min}
                max={OFFLINE_LIMITS.daysBack.max}
                step="1"
                required
                defaultValue={settings.daysBack}
              />
            </div>
            <div className="field">
              <label htmlFor="daysAhead">Days after today</label>
              <input
                id="daysAhead"
                name="daysAhead"
                type="number"
                min={OFFLINE_LIMITS.daysAhead.min}
                max={OFFLINE_LIMITS.daysAhead.max}
                step="1"
                required
                defaultValue={settings.daysAhead}
              />
            </div>
            <div className="field">
              <label htmlFor="refreshMinutes">Refresh every (minutes)</label>
              <input
                id="refreshMinutes"
                name="refreshMinutes"
                type="number"
                min={OFFLINE_LIMITS.refreshMinutes.min}
                max={OFFLINE_LIMITS.refreshMinutes.max}
                step="1"
                required
                defaultValue={settings.refreshMinutes}
              />
            </div>
          </div>
          <label className="field-inline">
            <input type="checkbox" name="includePhones" defaultChecked={settings.includePhones} />
            Include customer and contact phone numbers
          </label>
          <div>
            <button type="submit" className="btn">
              Save
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
