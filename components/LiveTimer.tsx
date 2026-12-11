"use client";

import { useEffect, useState } from "react";

/** Elapsed time as Jobber's timer shows it: "0:05:09", "12:34:56". */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// A running clock showing how long someone has been clocked in, ticking every
// second (Jobber shows a live timer rather than "Clocked in since ...").
// Elapsed time doesn't depend on any time zone.
export function LiveTimer({ since, className }: { since: Date | string; className?: string }) {
  const start = new Date(since).getTime();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [start]);

  return (
    <span
      className={className ? `live-timer ${className}` : "live-timer"}
      role="timer"
      aria-live="off"
      suppressHydrationWarning
    >
      {formatElapsed(now - start)}
    </span>
  );
}
