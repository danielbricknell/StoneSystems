"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import type { Item } from "@/lib/tasks";
import { START, type Action } from "../../../ActionButton";

function Buttons({ finish, left }: { finish: (formData: FormData) => void; left: number }) {
  const { pending } = useFormStatus();
  return (
    <div className="button-row">
      <button type="submit" formAction={finish} className="btn" disabled={pending}>
        {left === 0 ? "Finish Check" : `Finish Check (${left} not checked)`}
      </button>
      <button type="submit" className="btn btn-secondary" disabled={pending}>
        Save Progress
      </button>
    </div>
  );
}

export function CheckForm({ save, finish, items, ticked, problems }: { save: Action; finish: Action; items: Item[]; ticked: string[]; problems: string | null }) {
  const [saved, runSave] = useFormState(save, START);
  const [finished, runFinish] = useFormState(finish, START);
  const [chosen, setChosen] = useState(ticked);
  const checked = items.filter((item) => chosen.includes(item.key)).length;
  const problem = finished.problem ?? saved.problem;
  const trucks = Array.from(new Set(items.map((item) => item.truck)));

  return (
    <form action={runSave} className="card stack">
      <div>
        <progress className="check-progress" value={checked} max={items.length} aria-label="Checked" />
        <span className="meta" aria-live="polite">
          {checked} of {items.length} checked
        </span>
      </div>
      {trucks.map((truck) => (
        <fieldset key={truck ?? ""} className="plain-fieldset">
          {truck && <legend className="section-title">{truck}</legend>}
          {items
            .filter((item) => item.truck === truck)
            .map((item) => (
              <label key={item.key} className="check-item">
                <input
                  type="checkbox"
                  name="ticked"
                  value={item.key}
                  checked={chosen.includes(item.key)}
                  onChange={(event) => setChosen(event.target.checked ? [...chosen, item.key] : chosen.filter((key) => key !== item.key))}
                />
                <span>{item.text}</span>
              </label>
            ))}
        </fieldset>
      ))}
      <label className="field">
        <span>Problems to report</span>
        <textarea name="problems" rows={3} maxLength={2000} defaultValue={problems ?? ""} />
      </label>
      {problem ? (
        <p className="notice notice-danger" role="alert">
          {problem}
        </p>
      ) : (
        saved.note && (
          <p className="notice notice-success" role="status">
            {saved.note}
          </p>
        )
      )}
      <Buttons finish={runFinish} left={items.length - checked} />
    </form>
  );
}
