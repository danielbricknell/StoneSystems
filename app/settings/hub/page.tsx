import Link from "next/link";
import { getSetting } from "@/lib/settings";
import { pageAdmin } from "@/lib/permissions";
import { saveHubSettings } from "../actions";

// Settings → Employee Hub.
export default async function HubSettingsPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  await pageAdmin();
  const [open, prefix, alertBelow, needTypes] = await Promise.all([
    getSetting("hub.openToEveryone"),
    getSetting("hub.companyToolPrefix"),
    getSetting("hub.supplyAlertBelow"),
    getSetting("hub.needTypes"),
  ]);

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
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Nothing was saved. The alert level has to be a whole number from 0, and there has to be at least one type.
        </p>
      )}
      <form action={saveHubSettings} className="card stack" key={JSON.stringify([open, prefix, alertBelow, needTypes])}>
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
        <div className="field">
          <label htmlFor="supplyAlertBelow">A new truck supply is low below</label>
          <input id="supplyAlertBelow" name="supplyAlertBelow" type="number" min={0} max={99999} step={1} required defaultValue={alertBelow} />
          <span className="meta">Filled in when a supply is added, and can be changed for each one. Supplies already on trucks keep their own.</span>
        </div>
        <div className="field">
          <label htmlFor="needTypes">What people can ask for in Things I Need, one per line</label>
          <textarea id="needTypes" name="needTypes" rows={4} required defaultValue={needTypes.join("\n")} />
          <span className="meta">Removing one doesn&apos;t change what was already asked for.</span>
        </div>
        <div>
          <button type="submit" className="btn">
            Save Settings
          </button>
        </div>
      </form>
      <div className="card stack">
        <p className="section-title">Old Employee Hub</p>
        <p className="meta">Bring over the tasks, supplies, tools and requests from the old hub on Claude.</p>
        <div>
          <Link href="/settings/hub/copy" className="btn btn-secondary">
            Copy the Old Hub
          </Link>
        </div>
      </div>
    </>
  );
}
