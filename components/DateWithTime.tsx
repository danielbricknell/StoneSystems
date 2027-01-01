import type { ReactNode } from "react";
import { formatDate, formatTime } from "@/lib/time";
import type { VisitLines } from "@/lib/visits";

// A date in a table, with its time small underneath so the column stays narrow.
function TwoLines({ date, time }: { date: string; time?: ReactNode }) {
  return (
    <>
      {date}
      {time && <> <span className="row-sub date-time">{time}</span></>}
    </>
  );
}

export function DateWithTime({ at }: { at: Date | string }) {
  return <TwoLines date={formatDate(at)} time={formatTime(at)} />;
}

/** The same for a visit: see visitWhenLines and visitStartLines. */
export function VisitDate({ lines }: { lines: VisitLines }) {
  return <TwoLines {...lines} />;
}
