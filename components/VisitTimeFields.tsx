"use client";

import { useState } from "react";

// A visit's start and end, with Jobber's "Anytime" for one that has no set
// time (then only the dates are asked for) and "Schedule later" for one that
// gets its date later. Sends startTime, endTime and anytime, or just later;
// values are Eastern, "YYYY-MM-DDTHH:MM".
export function VisitTimeFields({
  start: savedStart = "",
  end: savedEnd = "",
  anytime: savedAnytime = false,
  later: savedLater = false,
  usual,
  required = true,
  what = "visit",
}: {
  start?: string;
  end?: string;
  anytime?: boolean;
  later?: boolean;
  usual: { start: string; end: string }; // times given to a date that has none
  required?: boolean;
  what?: "visit" | "assessment";
}) {
  const [start, setStart] = useState(savedStart);
  const [end, setEnd] = useState(savedEnd);
  const [anytime, setAnytime] = useState(savedAnytime);
  const [later, setLater] = useState(savedLater);

  const type = anytime ? "date" : "datetime-local";
  const shown = (value: string) => (anytime ? value.slice(0, 10) : value);
  const typed = (value: string, before: string, time: string) =>
    anytime && value ? `${value}T${before.slice(11) || time}` : value;

  function changeAnytime(on: boolean) {
    setAnytime(on);
    // Back to set times: an end left out means the same day.
    if (!on && start && !end) setEnd(`${start.slice(0, 10)}T${usual.end}`);
  }

  const laterField = (
    <label className="field-inline">
      <input type="checkbox" name="later" checked={later} onChange={(event) => setLater(event.target.checked)} /> Schedule
      later
    </label>
  );
  if (later) {
    return (
      <>
        {laterField}
        <p className="meta">The {what} is added without a date. It waits under Unscheduled on the Schedule.</p>
      </>
    );
  }

  return (
    <>
      {laterField}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="startTime">{anytime ? "Start date" : "Start"}</label>
          <input
            id="startTime"
            name="startTime"
            type={type}
            required={required || !!end}
            value={shown(start)}
            onChange={(event) => setStart(typed(event.target.value, start, usual.start))}
          />
        </div>
        <div className="field">
          <label htmlFor="endTime">{anytime ? "End date (if longer than a day)" : "End"}</label>
          <input
            id="endTime"
            name="endTime"
            type={type}
            required={!anytime && (required || !!start)}
            min={shown(start) || undefined}
            value={shown(end)}
            onChange={(event) => setEnd(typed(event.target.value, end, usual.end))}
          />
        </div>
      </div>
      <label className="field-inline">
        <input type="checkbox" name="anytime" checked={anytime} onChange={(event) => changeAnytime(event.target.checked)} />{" "}
        Anytime (no set time)
      </label>
    </>
  );
}
