import { getSetting } from "@/lib/settings";
import { hubManagers } from "@/lib/need-alerts";
import { pageAdmin } from "@/lib/permissions";
import { saveHubSettings } from "../actions";

// Settings → Employee Hub.
export default async function HubSettingsPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  await pageAdmin();
  const [prefix, alertBelow, needTypes, skip, managers] = await Promise.all([
    getSetting("hub.companyToolPrefix"),
    getSetting("hub.supplyAlertBelow"),
    getSetting("hub.needTypes"),
    getSetting("hub.urgentEmailSkip"),
    hubManagers(),
  ]);

  return (
    <>
      <div className="page-header">
        <h1>Employee Hub</h1>
      </div>
      <p className="meta">Who can open it, and who manages everyone&apos;s, is set for each person in Manage Team.</p>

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
      <form action={saveHubSettings} className="card stack" key={JSON.stringify([prefix, alertBelow, needTypes, skip])}>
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
        <fieldset className="field plain-fieldset">
          <legend>Who gets an email about urgent requests</legend>
          {managers.map(({ id, fullName, email, reachable }) => (
            <label key={id} className="field-inline">
              <input type="hidden" name="alertListed" value={id} />
              <input type="checkbox" name="alert" value={id} defaultChecked={!skip.includes(id)} /> {fullName} ({email}){!reachable && ", which isn't an address that can be emailed"}
            </label>
          ))}
          <span className="meta">
            Everyone who manages the Employee Hub is listed. Nobody is emailed about their own. The text, and whether emails are sent at all, is in
            Settings → Emails.
          </span>
        </fieldset>
        <div>
          <button type="submit" className="btn">
            Save Settings
          </button>
        </div>
      </form>
    </>
  );
}
