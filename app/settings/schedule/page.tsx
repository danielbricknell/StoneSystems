import { getSetting, SCHEDULE_LIMITS } from "@/lib/settings";
import { saveScheduleSettings } from "../actions";
import { pageAdmin } from "@/lib/permissions";

function hourLabel(hour: number) {
  if (hour === 0 || hour === 24) return "12 AM (midnight)";
  if (hour === 12) return "12 PM";
  return hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
}

export default async function ScheduleSettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const settings = await getSetting("schedule.view");
  const { min, max } = SCHEDULE_LIMITS.visitMinutes;
  const months = SCHEDULE_LIMITS.recurringMonths;

  return (
    <>
      <div className="page-header">
        <h1>Schedule</h1>
      </div>

      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Schedule settings saved.
        </p>
      )}
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not saved. The day has to end after it starts, and a visit needs a start time and a length of{" "}
          {min} to {max} minutes. A recurring job lasts {months.min} to {months.max} months.
        </p>
      )}

      <form action={saveScheduleSettings} className="card stack">
        <p className="section-title">Calendar</p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="weekStartsOn">Week starts on</label>
            <select id="weekStartsOn" name="weekStartsOn" defaultValue={settings.weekStartsOn}>
              <option value="sunday">Sunday</option>
              <option value="monday">Monday</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="dayStartHour">Day view starts at</label>
            <select id="dayStartHour" name="dayStartHour" defaultValue={settings.dayStartHour}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="dayEndHour">Day view ends at</label>
            <select id="dayEndHour" name="dayEndHour" defaultValue={settings.dayEndHour}>
              {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="meta">Day view widens by itself to fit a visit outside these hours.</p>

        <p className="section-title">New visits</p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="visitStart">Start time</label>
            <input id="visitStart" name="visitStart" type="time" required defaultValue={settings.visitStart} />
          </div>
          <div className="field">
            <label htmlFor="visitMinutes">Length (minutes)</label>
            <input
              id="visitMinutes"
              name="visitMinutes"
              type="number"
              min={min}
              max={max}
              required
              defaultValue={settings.visitMinutes}
            />
          </div>
        </div>
        <p className="meta">Used when an unscheduled job is dragged onto the schedule.</p>

        <p className="section-title">New recurring jobs</p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="recurringMonths">End after (months)</label>
            <input
              id="recurringMonths"
              name="recurringMonths"
              type="number"
              min={months.min}
              max={months.max}
              required
              defaultValue={settings.recurringMonths}
            />
          </div>
        </div>
        <p className="meta">What the form starts with. It can be changed on each job.</p>
        <div>
          <button type="submit" className="btn">
            Save
          </button>
        </div>
      </form>
    </>
  );
}
