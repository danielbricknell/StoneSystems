"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CopyProgress } from "@/lib/testing/copy";

const NAMES: Record<string, string> = {
  user: "team members", customer: "customers", property: "properties", request: "requests", quote: "quotes", job: "jobs", visit: "visits",
  invoice: "invoices", time: "hours", expense: "expenses",
};
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Copies from Jobber a part at a time, showing how far it is. `auto` starts it
// when the page opens: today's copy hasn't been made or didn't finish.
export function CopyNow({ auto }: { auto: boolean }) {
  const router = useRouter();
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const copy = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    let runId: string | undefined;
    let misses = 0;
    while (running.current) {
      try {
        const res = await fetch("/api/testing/jobber/copy", { method: "POST", body: JSON.stringify({ runId }) });
        const next = (await res.json()) as CopyProgress & { error?: string };
        if (!res.ok) throw new Error(next.error ?? "The server didn't answer.");
        misses = 0;
        runId = next.runId;
        setProgress(next);
        if (next.state === "failed") setError(next.error ?? "It stopped.");
        if (next.state === "complete" || next.state === "failed") break;
        if (next.state === "busy") await pause(3000);
      } catch (err) {
        // A dropped connection: what was copied is saved, so try again.
        if (++misses > 3) {
          setError(err instanceof Error ? err.message : "The connection dropped.");
          break;
        }
        await pause(2000 * misses);
      }
    }
    running.current = false;
    setBusy(false);
    router.refresh();
  }, [router]);

  useEffect(() => {
    if (auto) void copy();
    return () => {
      running.current = false;
    };
  }, [auto, copy]);

  const counts = Object.entries(NAMES).flatMap(([kind, name]) => (progress?.counts[kind] ? [`${progress.counts[kind]!.toLocaleString("en-US")} ${name}`] : []));
  return (
    <>
      <button type="button" className="btn" onClick={() => void copy()} disabled={busy}>
        {busy ? "Copying…" : "Copy now"}
      </button>
      {(busy || error) && (
        <p className={`notice ${error ? "notice-danger" : ""} copy-progress`} role="status">
          {error
            ? `The copy stopped: ${error} Everything up to there is saved. Copy now carries on from there.`
            : `${progress?.doing ?? "Starting"}… ${counts.join(", ")}`}
        </p>
      )}
    </>
  );
}
