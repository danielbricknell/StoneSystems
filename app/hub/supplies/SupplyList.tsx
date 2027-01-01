"use client";

import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { isLow, MAX_COUNT, readCount } from "@/lib/supplies";
import { nudge, setTo } from "../supply-actions";

type Supply = { id: string; name: string; unit: string | null; count: number; alertBelow: number; asked: boolean };
type Change = { by: number } | { to: number };

const apply = (count: number, change: Change) => ("to" in change ? change.to : Math.min(MAX_COUNT, Math.max(0, count + change.by)));

/**
 * The supplies on a truck. They stay in the order they had when the page was
 * opened, so a row doesn't move away under someone's finger while counting.
 */
export function SupplyList({ supplies, manages }: { supplies: Supply[]; manages: boolean }) {
  const [order] = useState(() => new Map(supplies.map((supply, i) => [supply.id, i])));
  const place = (supply: Supply) => order.get(supply.id) ?? order.size;
  return (
    <ul className="tool-list card">
      {[...supplies]
        .sort((a, b) => place(a) - place(b))
        .map((supply) => (
          <SupplyRow key={supply.id} supply={supply} manages={manages} />
        ))}
    </ul>
  );
}

function SupplyRow({ supply, manages }: { supply: Supply; manages: boolean }) {
  // Shown straight away; once saved, the real count takes over, so what
  // someone else counted in the meantime is in it too.
  const [count, show] = useOptimistic(supply.count, apply);
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [, start] = useTransition();
  const saving = useRef(0);
  const low = isLow({ count, alertBelow: supply.alertBelow });

  function save(change: Change) {
    // While earlier taps are still saving, one that failed stays on screen.
    if (saving.current === 0) setProblem(null);
    saving.current += 1;
    start(async () => {
      show(change);
      try {
        const refused = "to" in change ? await setTo(supply.id, change.to) : await nudge(supply.id, change.by);
        if (refused) setProblem(refused);
      } catch {
        // It may have been saved with only the answer lost.
        setProblem("Couldn't tell if that was saved. Check the count when you have signal.");
      } finally {
        saving.current -= 1;
      }
    });
  }

  function saveTyped() {
    if (typed === null) return;
    const to = readCount(typed);
    setTyped(null);
    if (to === null) setProblem("The count has to be a whole number from 0.");
    else if (to !== count) save({ to });
  }

  return (
    <li className={low ? "is-low" : undefined}>
      <span className="tool-what">
        {supply.name} {low && <span className="badge badge-danger">Low</span>}{" "}
        {supply.asked && <span className="badge badge-info">Restock requested</span>}
        <span className="meta">Alert below {supply.alertBelow}</span>
      </span>
      <span className="count-box">
        <button type="button" className="btn btn-secondary btn-small" aria-label={`One less ${supply.name}`} disabled={count === 0} onClick={() => save({ by: -1 })}>
          −
        </button>
        <input
          inputMode="numeric"
          aria-label={`How many ${supply.name}`}
          value={typed ?? String(count)}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={saveTyped}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") setTyped(null);
          }}
        />
        <button type="button" className="btn btn-secondary btn-small" aria-label={`One more ${supply.name}`} onClick={() => save({ by: 1 })}>
          +
        </button>
        <span className="count-unit meta">{supply.unit}</span>
      </span>
      {manages && (
        <Link href={`/hub/supplies/${supply.id}`} className="btn-text" aria-label={`Edit ${supply.name}`}>
          Edit
        </Link>
      )}
      {problem && (
        <span role="alert" className="error-text row-problem">
          {problem}
        </span>
      )}
    </li>
  );
}
