// Which timer is running, as this device knows it (browser-side).

import type { OutboxItem } from "./offline-store";
import { GENERAL } from "./time-work";
import type { WorkPack } from "./work-pack";

export type OpenTimer = {
  jobId: string | null;
  requestId: string | null; // on its assessment. Neither: General time or a category
  jobTitle: string;
  since: string;
  resumeGeneral: boolean; // General time starts again when this is stopped
  timeEntryId?: string; // clocked in online
  clockInChangeId?: string; // clocked in on this device, maybe not sent yet
};

export function isGeneralTimer(timer: OpenTimer): boolean {
  return timer.jobId === null && timer.requestId === null && timer.jobTitle === GENERAL;
}

// What the server last said, then the changes made on this device since. The
// switching here matches lib/timers.ts, so the phone shows the same thing
// before and after it syncs.
export function openTimer(pack: WorkPack, outbox: OutboxItem[]): OpenTimer | null {
  let open: OpenTimer | null = pack.openEntry
    ? {
        jobId: pack.openEntry.jobId,
        requestId: pack.openEntry.requestId ?? null,
        jobTitle: pack.openEntry.jobTitle,
        since: pack.openEntry.clockIn,
        resumeGeneral: pack.openEntry.resumeGeneral ?? false,
        timeEntryId: pack.openEntry.id,
      }
    : null;
  const general = (item: OutboxItem): OpenTimer => ({
    jobId: null,
    requestId: null,
    jobTitle: GENERAL,
    since: item.at,
    resumeGeneral: false,
    clockInChangeId: item.id,
  });
  for (const item of outbox) {
    if (item.error || item.userId !== pack.userId) continue;
    if (item.type === "clock-in") {
      const at = item.jobId ?? item.requestId; // an assessment's visit has its request as `job`
      open = at
        ? {
            jobId: item.jobId,
            requestId: item.requestId ?? null,
            jobTitle: pack.visits.find((v) => v.job.id === at)?.job.title ?? (item.jobId ? "a job" : "an assessment"),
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
    requestId: open.requestId,
    timeEntryId: open.timeEntryId,
    clockInChangeId: open.timeEntryId ? undefined : open.clockInChangeId,
    then,
  };
}
