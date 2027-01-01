"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import { SubmitButton } from "@/components/SubmitButton";
import { MAX_COUNT } from "@/lib/supplies";
import { START, type Action } from "../ActionButton";

/** Puts a supply on other trucks too. The ones that have it can't be chosen. */
export function CopySupply({ action, count, trucks }: { action: Action; count: number; trucks: { id: string; name: string; has: boolean }[] }) {
  const [{ problem, note }, save] = useFormState(action, START);
  const [chosen, setChosen] = useState<string[]>([]);
  const free = trucks.filter((truck) => !truck.has).map((truck) => truck.id);
  const picked = chosen.filter((id) => free.includes(id)); // without those copied to just now

  return (
    <form action={save} className="card stack">
      <p className="section-title">Copy to other trucks</p>
      {problem && (
        <p className="notice notice-danger" role="alert">
          {problem}
        </p>
      )}
      {note && !problem && (
        <p className="notice notice-success" role="status">
          {note}
        </p>
      )}
      <div className="stack-tight">
        {free.length > 1 && (
          <label className="check-line">
            <input type="checkbox" checked={picked.length === free.length} onChange={(event) => setChosen(event.target.checked ? free : [])} />
            <strong>All trucks</strong>
          </label>
        )}
        {trucks.map((truck) => (
          <label key={truck.id} className="check-line">
            <input
              type="checkbox"
              name="truck"
              value={truck.id}
              disabled={truck.has}
              checked={picked.includes(truck.id)}
              onChange={(event) => setChosen(event.target.checked ? [...picked, truck.id] : picked.filter((id) => id !== truck.id))}
            />
            {truck.name} {truck.has && <span className="meta">already has it</span>}
          </label>
        ))}
      </div>
      <label className="field">
        <span>In each truck now *</span>
        <input name="count" type="number" inputMode="numeric" required min={0} max={MAX_COUNT} step={1} defaultValue={count} />
        <span className="meta">The alert level and unit are copied too. After that each truck keeps its own count.</span>
      </label>
      <div>
        <SubmitButton disabled={picked.length === 0}>Copy</SubmitButton>
      </div>
    </form>
  );
}
