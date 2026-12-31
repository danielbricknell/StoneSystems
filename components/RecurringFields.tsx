"use client";

import { useEffect, useState } from "react";
import { addCalendarDays, addCalendarMonths, formatCalendarDate, isDateString } from "@/lib/time";
import {
  RECURRENCE_LIMITS,
  REPEAT_UNITS,
  SCHEDULE_PROBLEMS,
  describeRepeat,
  lastDayAfter,
  readVisitSchedule,
  visitDays,
  weekdayOf,
  type RepeatUnit,
  type VisitSchedule,
} from "@/lib/recurrence";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PRESETS = {
  daily: { every: 1, unit: "day" },
  weekly: { every: 1, unit: "week" },
  biweekly: { every: 2, unit: "week" },
  monthly: { every: 1, unit: "month" },
} as const;
type Choice = keyof typeof PRESETS | "needed" | "custom";

/** Which of Jobber's choices this is. */
function choiceOf({ start, repeat }: VisitSchedule): Choice {
  if (!repeat) return "needed";
  const plain = repeat.weekdays.length === 0 || (repeat.weekdays.length === 1 && repeat.weekdays[0] === weekdayOf(start));
  const preset = (Object.keys(PRESETS) as (keyof typeof PRESETS)[]).find((key) => PRESETS[key].every === repeat.every && PRESETS[key].unit === repeat.unit);
  return preset && plain ? preset : "custom";
}

const showDay = (day: string) => formatCalendarDate(day, { dateStyle: "medium" });

// A recurring job's schedule, with Jobber's choices. Sends `schedule` as JSON;
// what it shows as the first and last visit is worked out as when it's saved.
export function RecurringFields({
  saved,
  usual,
  today,
  months,
  onValid,
}: {
  saved?: VisitSchedule;
  usual: { start: string; end: string };
  today: string;
  months: number; // how long a new one runs
  onValid?: (ok: boolean) => void;
}) {
  const [start, setStart] = useState(saved?.start ?? today);
  const [anytime, setAnytime] = useState(saved ? !saved.times : false);
  const [from, setFrom] = useState(saved?.times?.start ?? usual.start);
  const [to, setTo] = useState(saved?.times?.end ?? usual.end);
  const [choice, setChoice] = useState<Choice>(saved ? choiceOf(saved) : "weekly");
  const [every, setEvery] = useState(String(saved?.repeat?.every ?? 1));
  const [unit, setUnit] = useState<RepeatUnit>(saved?.repeat?.unit ?? "week");
  const [weekdays, setWeekdays] = useState<number[]>(saved?.repeat?.weekdays ?? []);
  const [ends, setEnds] = useState<"after" | "on">(saved ? "on" : "after");
  const [count, setCount] = useState(String(months));
  const [countUnit, setCountUnit] = useState<RepeatUnit>("month");
  const [last, setLast] = useState(saved?.last ?? "");

  const okStart = isDateString(start);
  const length = Number(count);
  const okLength = Number.isInteger(length) && length >= 1 && length <= RECURRENCE_LIMITS.duration;
  const repeat = choice === "needed" ? null : choice === "custom" ? { every: Number(every), unit, weekdays: unit === "week" ? weekdays : [] } : { ...PRESETS[choice], weekdays: [] };
  const schedule = {
    start,
    times: anytime ? null : { start: from, end: to },
    repeat,
    last: ends === "on" ? last : okStart && okLength ? lastDayAfter(start, length, countUnit) : "",
  };
  const read = readVisitSchedule(schedule);
  const ok = typeof read !== "string";
  useEffect(() => onValid?.(ok), [ok, onValid]);

  const say = (key: keyof typeof PRESETS) => (okStart ? describeRepeat({ start, repeat: { ...PRESETS[key], weekdays: [] } }) : describeRepeat({ start: today, repeat: { ...PRESETS[key], weekdays: [] } }));
  const days = ok ? visitDays(read) : [];

  function choose(next: Choice) {
    // Custom starts from what was chosen before it.
    if (next === "custom" && choice !== "needed" && choice !== "custom") {
      setEvery(String(PRESETS[choice].every));
      setUnit(PRESETS[choice].unit);
      setWeekdays(okStart ? [weekdayOf(start)] : []);
    }
    setChoice(next);
  }

  return (
    <>
      <input type="hidden" name="schedule" value={JSON.stringify(schedule)} />
      <div className="form-grid">
        <div className="field">
          <label htmlFor="scheduleStart">Start date</label>
          <input id="scheduleStart" type="date" required value={start} onChange={(event) => setStart(event.target.value)} />
        </div>
        {!anytime && (
          <>
            <div className="field">
              <label htmlFor="scheduleFrom">Start time</label>
              <input id="scheduleFrom" type="time" required value={from} onChange={(event) => setFrom(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="scheduleTo">End time</label>
              <input id="scheduleTo" type="time" required value={to} onChange={(event) => setTo(event.target.value)} />
            </div>
          </>
        )}
      </div>
      <label className="field-inline">
        <input type="checkbox" checked={anytime} onChange={(event) => setAnytime(event.target.checked)} /> Anytime (no set time)
      </label>

      <div className="field">
        <label htmlFor="repeats">Repeats</label>
        <select id="repeats" value={choice} onChange={(event) => choose(event.target.value as Choice)}>
          {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((key) => (
            <option key={key} value={key}>
              {say(key)}
            </option>
          ))}
          <option value="needed">As needed - we won&apos;t prompt you</option>
          <option value="custom">Custom schedule</option>
        </select>
      </div>
      {choice === "custom" && (
        <>
          <div className="form-inline">
            <div className="field">
              <label htmlFor="every">Every</label>
              <input id="every" type="number" min={1} max={RECURRENCE_LIMITS.every} required value={every} onChange={(event) => setEvery(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="everyUnit">Period</label>
              <select id="everyUnit" value={unit} onChange={(event) => setUnit(event.target.value as RepeatUnit)}>
                {REPEAT_UNITS.map((value) => (
                  <option key={value} value={value}>
                    {value[0]!.toUpperCase() + value.slice(1)}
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
                      onChange={(event) => setWeekdays(event.target.checked ? [...weekdays, day] : weekdays.filter((d) => d !== day))}
                    />{" "}
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </>
      )}

      <fieldset className="choice-row">
        <legend>Ends</legend>
        <label className="field-inline">
          <input type="radio" checked={ends === "after"} onChange={() => setEnds("after")} /> After
        </label>
        <label className="field-inline">
          <input
            type="radio"
            checked={ends === "on"}
            onChange={() => {
              setEnds("on");
              if (!last && okStart) setLast(schedule.last || addCalendarDays(addCalendarMonths(start, months), 0));
            }}
          />{" "}
          On a date
        </label>
      </fieldset>
      {ends === "after" ? (
        <div className="form-inline">
          <div className="field">
            <label htmlFor="endCount">Number</label>
            <input id="endCount" type="number" min={1} max={RECURRENCE_LIMITS.duration} required value={count} onChange={(event) => setCount(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="endUnit">Length</label>
            <select id="endUnit" value={countUnit} onChange={(event) => setCountUnit(event.target.value as RepeatUnit)}>
              {REPEAT_UNITS.map((value) => (
                <option key={value} value={value}>
                  {value[0]!.toUpperCase() + value.slice(1)}s
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="endDate">Last day</label>
          <input id="endDate" type="date" required min={start} value={last} onChange={(event) => setLast(event.target.value)} />
        </div>
      )}

      {!ok ? (
        <p className="error-text" role="alert">
          {SCHEDULE_PROBLEMS[read]}
        </p>
      ) : (
        <p className="meta" aria-live="polite">
          {describeRepeat(read)}.{" "}
          {read.repeat
            ? `First visit ${showDay(days[0]!)}, last ${showDay(days.at(-1)!)}. ${days.length} ${days.length === 1 ? "visit" : "visits"} in all.`
            : `No visits are made; add them on the job when they're needed. The job runs until ${showDay(read.last)}.`}
        </p>
      )}
    </>
  );
}
