import { toBusinessDateTimeInput } from "@/lib/time";

type Values = {
  userId: string;
  jobId: string;
  clockIn: Date | string; // a string is already an input value
  clockOut: Date | string | null;
  breakMinutes: number | null;
  billable: boolean;
  notes: string | null;
};

const inputValue = (value: Date | string | null) =>
  value === null ? "" : typeof value === "string" ? value : toBusinessDateTimeInput(value);

// The fields of New and Edit time entry. `people` is left out when the
// person can't be chosen (your own time, or an existing entry).
export function TimeEntryFields({
  people,
  personName,
  jobs,
  values,
  endRequired,
}: {
  people?: { id: string; fullName: string }[];
  personName: string;
  jobs: { id: string; title: string; customer: { name: string } }[];
  values: Values;
  endRequired: boolean;
}) {
  return (
    <div className="card stack">
      <div className="form-grid">
        <div className="field">
          {people ? (
            <>
              <label htmlFor="userId">Team member *</label>
              <select id="userId" name="userId" required defaultValue={values.userId}>
                {people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.fullName}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <span className="field-label">Team member</span>
              <p className="field-value">{personName}</p>
            </>
          )}
        </div>
        <div className="field">
          <label htmlFor="jobId">Job *</label>
          <select id="jobId" name="jobId" required defaultValue={values.jobId}>
            <option value="">Select a job</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.customer.name} – {job.title}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="clockIn">Start *</label>
          <input id="clockIn" name="clockIn" type="datetime-local" required defaultValue={inputValue(values.clockIn)} />
        </div>
        <div className="field">
          <label htmlFor="clockOut">End{endRequired ? " *" : ""}</label>
          <input
            id="clockOut"
            name="clockOut"
            type="datetime-local"
            required={endRequired}
            defaultValue={inputValue(values.clockOut)}
          />
          {!endRequired && <span className="meta">Leave empty to keep the timer running.</span>}
        </div>
        <div className="field">
          <label htmlFor="breakMinutes">Break (minutes)</label>
          <input id="breakMinutes" name="breakMinutes" type="number" min="0" defaultValue={values.breakMinutes ?? 0} />
        </div>
      </div>
      <label className="field-inline">
        <input name="billable" type="checkbox" defaultChecked={values.billable} /> Billable
      </label>
      <div className="field">
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={2} defaultValue={values.notes ?? ""} />
      </div>
    </div>
  );
}
