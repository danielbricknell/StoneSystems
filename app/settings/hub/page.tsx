import { getSetting } from "@/lib/settings";
import { pageAdmin } from "@/lib/permissions";
import { saveHubSettings } from "../actions";

// Settings → Employee Hub.
export default async function HubSettingsPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  await pageAdmin();
  const [open, prefix] = await Promise.all([getSetting("hub.openToEveryone"), getSetting("hub.companyToolPrefix")]);

  return (
    <>
      <div className="page-header">
        <h1>Employee Hub</h1>
      </div>

      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Employee Hub settings saved.
        </p>
      )}
      <form action={saveHubSettings} className="card stack" key={`${open}:${prefix}`}>
        <div className="field">
          <label htmlFor="openTo">Who can open it</label>
          <select id="openTo" name="openTo" defaultValue={open ? "everyone" : "admins"}>
            <option value="admins">Administrators only</option>
            <option value="everyone">Everyone on the team</option>
          </select>
          <span className="meta">
            People see their own. To let someone see and change everyone&apos;s, turn on &quot;Manage everyone&apos;s
            Employee Hub&quot; for them in Manage Team.
          </span>
        </div>
        <div className="field">
          <label htmlFor="companyToolPrefix">Company tool numbers start with</label>
          <input id="companyToolPrefix" name="companyToolPrefix" maxLength={10} defaultValue={prefix} />
          <span className="meta">For numbers filled in automatically, like {prefix}015. Changing it leaves existing numbers as they are.</span>
        </div>
        <div>
          <button type="submit" className="btn">
            Save Settings
          </button>
        </div>
      </form>
    </>
  );
}
