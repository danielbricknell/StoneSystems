import { getSetting } from "@/lib/settings";
import { saveTimeCategories } from "../actions";
import { pageAdmin } from "@/lib/permissions";

// Settings → Timesheets.
export default async function TimesheetSettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const categories = await getSetting("timesheets.categories");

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
      <div className="card">
        <p className="section-title">Time categories</p>
        <p className="meta">
          What your team can clock in to when it isn&apos;t for a job. This time counts towards their hours, except
          Break, which is unpaid. It&apos;s never billable. General is always in the list, so it doesn&apos;t need adding here.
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

