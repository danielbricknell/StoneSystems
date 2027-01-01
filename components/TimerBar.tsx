"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { clockOutNow } from "@/app/time/actions";
import { LiveTimer } from "@/components/LiveTimer";
import {
  loadOutbox,
  loadWorkPack,
  OUTBOX_EVENT,
  type OutboxItem,
  queueChange,
  refreshWorkPack,
  WORK_PACK_EVENT,
} from "@/lib/offline-store";
import { openTimer, stopChange } from "@/lib/open-timer";
import { workHref } from "@/lib/time-work";
import type { WorkPack } from "@/lib/work-pack";

type Shown = { href: string | null; title: string; since: string };

// My running timer, on every page while I'm on the clock, so nobody forgets to
// clock out. Clock Out here always means off the clock, whatever is running.
//
// `timer` is what the server said when the page was made (`asOf`). The copy
// kept for My Visits is refreshed in the background, so a newer one wins. On
// My Visits itself the bar works from that copy alone, with or without signal.
export function TimerBar({ timer, asOf, timesheets }: { timer: Shown | null; asOf: string; timesheets: boolean }) {
  const onVisits = usePathname() === "/visits";
  const [pack, setPack] = useState<WorkPack | null>(null);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadWorkPack().then((stored) => stored && setPack((current) => current ?? stored));
    loadOutbox().then(setOutbox);
    const onPack = (event: Event) => setPack((event as CustomEvent<WorkPack | null>).detail);
    const onOutbox = (event: Event) => setOutbox((event as CustomEvent<OutboxItem[]>).detail);
    window.addEventListener(WORK_PACK_EVENT, onPack);
    window.addEventListener(OUTBOX_EVENT, onOutbox);
    return () => {
      window.removeEventListener(WORK_PACK_EVENT, onPack);
      window.removeEventListener(OUTBOX_EVENT, onOutbox);
    };
  }, []);

  // Clocked in or out on this page: bring My Visits' copy up to date too.
  const timerKey = timer ? `${timer.href}:${timer.title}:${timer.since}` : "";
  const lastKey = useRef(timerKey);
  useEffect(() => {
    if (lastKey.current === timerKey) return;
    lastKey.current = timerKey;
    void refreshWorkPack({ force: true });
  }, [timerKey]);

  const local = pack ? openTimer(pack, outbox) : null;
  const useLocal = onVisits || (pack !== null && pack.generatedAt > asOf);
  const shown: Shown | null = useLocal
    ? local && { href: workHref(local), title: local.jobTitle, since: local.since }
    : timer;
  if (!shown) return null;

  async function clockOutHere() {
    if (!local) return;
    setBusy(true);
    try {
      await queueChange(stopChange(local, "off"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="timer-bar no-print" role="region" aria-label="Running timer">
      <span className="timer-bar-dot" aria-hidden="true" />
      <span className="timer-bar-text">
        <span className="timer-bar-label">On the clock</span>
        {onVisits || (!shown.href && !timesheets) ? (
          <strong>{shown.title}</strong>
        ) : (
          <Link href={shown.href ?? "/time"}>{shown.title}</Link>
        )}
      </span>
      <LiveTimer since={shown.since} />
      {onVisits ? (
        <button type="button" className="btn timer-bar-button" onClick={clockOutHere} disabled={busy}>
          Clock Out
        </button>
      ) : (
        <form action={clockOutNow}>
          <ClockOutButton />
        </form>
      )}
    </div>
  );
}

function ClockOutButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn timer-bar-button" disabled={pending}>
      Clock Out
    </button>
  );
}
