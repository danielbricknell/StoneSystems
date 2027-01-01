import { WorkSelect } from "@/components/WorkSelect";
import type { AssessmentOption } from "@/lib/assessment-options";
import { toBusinessDateTimeInput } from "@/lib/time";
import { workValue } from "@/lib/time-work";

type Values = {
  userId: string;
  jobId: string | null;
  requestId: string | null;
  category: string | null;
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
  assessments,
  categories,
  values,
  endRequired,
}: {
  people?: { id: string; fullName: string }[];
  personName: string;
  jobs: { id: string; number: number; title: string; customer: { name: string } }[];
  assessments: AssessmentOption[];
  categories: string[];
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
        <WorkSelect jobs={jobs} assessments={assessments} categories={categories} defaultValue={workValue(values)} label="Job or category *" />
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
        <span className="meta">(time on a job only)</span>
      </label>
      <div className="field">
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={2} defaultValue={values.notes ?? ""} />
      </div>
    </div>
  );
}
