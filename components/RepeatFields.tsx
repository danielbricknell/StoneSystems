"use client";

import { RECURRENCE_LIMITS, REPEAT_UNITS, type RepeatUnit } from "@/lib/recurrence";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** `every` is as typed, so the field can be empty for a moment. */
export type RepeatValue = { every: string; unit: RepeatUnit; weekdays: number[] };

// A custom schedule: every so many days, weeks, months or years. For the
// visits of a recurring job, and for its invoices.
export function RepeatFields({ value, onChange, id = "" }: { value: RepeatValue; onChange: (value: RepeatValue) => void; id?: string }) {
  const { every, unit, weekdays } = value;
  return (
    <>
      <div className="form-inline">
        <div className="field">
          <label htmlFor={`${id}every`}>Every</label>
          <input
            id={`${id}every`}
            type="number"
            min={1}
            max={RECURRENCE_LIMITS.every}
            required
            value={every}
            onChange={(event) => onChange({ ...value, every: event.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}everyUnit`}>Period</label>
          <select id={`${id}everyUnit`} value={unit} onChange={(event) => onChange({ ...value, unit: event.target.value as RepeatUnit })}>
            {REPEAT_UNITS.map((option) => (
              <option key={option} value={option}>
                {option[0]!.toUpperCase() + option.slice(1)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {unit === "week" && (
        <fieldset className="field plain-fieldset">
          <legend className="field-label">On</legend>
          <div className="checkbox-list">
            {DAYS.map((name, day) => (
              <label key={name} className="field-inline">
                <input
                  type="checkbox"
                  checked={weekdays.includes(day)}
                  onChange={(event) => onChange({ ...value, weekdays: event.target.checked ? [...weekdays, day] : weekdays.filter((d) => d !== day) })}
                />{" "}
                {name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}
