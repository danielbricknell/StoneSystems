import { getSetting, PAY_PERIOD_FREQUENCIES } from "@/lib/settings";
import { formatPayPeriod, payPeriodContaining, previousPayPeriod } from "@/lib/pay-periods";
import { addCalendarDays, businessDateString, formatCalendarDate } from "@/lib/time";
import { saveTimeCategories, saveTimesheetSettings } from "../actions";

// Settings → Timesheets, after Jobber's Timesheets → Settings → Pay periods.
export default async function TimesheetSettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const [settings, categories] = await Promise.all([
    getSetting("timesheets.payPeriod"),
    getSetting("timesheets.categories"),
  ]);
  const current = payPeriodContaining(businessDateString(), settings);
  const previous = previousPayPeriod(current, settings);

  return (
    <>
      <div className="page-header">
        <h1>Timesheets</h1>
      </div>

      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Timesheet settings saved.
        </p>
      )}
      {searchParams.error && (
        <p className="notice notice-danger" role="status">
          Not saved. Pick a frequency and a valid start date.
        </p>
      )}

      <div className="card">
        <p className="section-title">Payroll period</p>
        <p className="meta">
          Sets the pay periods on <strong>Timesheets → Pay period</strong>, where hours are approved a
          whole period at a time.
        </p>
        <form action={saveTimesheetSettings} className="stack">
          <div className="form-inline">
            <div className="field">
              <label htmlFor="frequency">Frequency</label>
              <select id="frequency" name="frequency" defaultValue={settings.frequency}>
                {PAY_PERIOD_FREQUENCIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="startsOn">Starts on</label>
              <input id="startsOn" name="startsOn" type="date" required defaultValue={settings.startsOn} />
            </div>
          </div>
          <p className="meta">
            For weekly and bi-weekly periods, pick the date a past pay period started. Semi-monthly periods
            always run from the 1st to the 15th and from the 16th to the end of the month.
          </p>
          <p className="meta">
            Current pay period: <strong>{formatPayPeriod(current)}</strong> (the one before was{" "}
            {formatPayPeriod(previous)}). The next one starts on{" "}
            {formatCalendarDate(addCalendarDays(current.end, 1), {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
            .
          </p>
          <div>
            <button type="submit" className="btn">
              Save
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Time categories</p>
        <p className="meta">
          What your team can clock in to when it isn&apos;t for a job. This time counts towards their hours, but is
          never billable.
        </p>
        <form action={saveTimeCategories} className="stack" key={categories.join()}>
          <div className="field">
            <label htmlFor="categories">One per line</label>
            <textarea id="categories" name="categories" rows={5} defaultValue={categories.join("\n")} />
            <span className="meta">Removing one doesn&apos;t change time already logged.</span>
          </div>
          <div>
            <button type="submit" className="btn">
              Save Categories
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

