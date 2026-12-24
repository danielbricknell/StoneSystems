// Which timer is running, as this device knows it (browser-side).

import type { OutboxItem } from "./offline-store";
import { GENERAL } from "./time-work";
import type { WorkPack } from "./work-pack";

export type OpenTimer = {
  jobId: string | null; // null: General time or a category
  jobTitle: string;
  since: string;
  resumeGeneral: boolean; // General time starts again when this is stopped
  timeEntryId?: string; // clocked in online
  clockInChangeId?: string; // clocked in on this device, maybe not sent yet
};

export function isGeneralTimer(timer: OpenTimer): boolean {
  return timer.jobId === null && timer.jobTitle === GENERAL;
}

// What the server last said, then the changes made on this device since. The
// switching here matches lib/timers.ts, so the phone shows the same thing
// before and after it syncs.
export function openTimer(pack: WorkPack, outbox: OutboxItem[]): OpenTimer | null {
  let open: OpenTimer | null = pack.openEntry
    ? {
        jobId: pack.openEntry.jobId,
        jobTitle: pack.openEntry.jobTitle,
        since: pack.openEntry.clockIn,
        resumeGeneral: pack.openEntry.resumeGeneral ?? false,
        timeEntryId: pack.openEntry.id,
      }
    : null;
  const general = (item: OutboxItem): OpenTimer => ({
    jobId: null,
    jobTitle: GENERAL,
    since: item.at,
    resumeGeneral: false,
    clockInChangeId: item.id,
  });
  for (const item of outbox) {
    if (item.error || item.userId !== pack.userId) continue;
    if (item.type === "clock-in") {
      open = item.jobId
        ? {
            jobId: item.jobId,
            jobTitle: pack.visits.find((v) => v.job.id === item.jobId)?.job.title ?? "a job",
            since: item.at,
            resumeGeneral: open !== null && (isGeneralTimer(open) || open.resumeGeneral),
            clockInChangeId: item.id,
          }
        : general(item);
    } else if (item.type === "clock-out") {
      open = item.then === "general" ? general(item) : null;
    }
  }
  return open;
}

/** The change that stops a timer: back to General time, or off the clock. */
export function stopChange(open: OpenTimer, then: "general" | "off") {
  return {
    type: "clock-out" as const,
    jobId: open.jobId,
    timeEntryId: open.timeEntryId,
    clockInChangeId: open.timeEntryId ? undefined : open.clockInChangeId,
    then,
  };
}
