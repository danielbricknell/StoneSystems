"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import type { Item } from "@/lib/tasks";
import { useHubForm, type Action } from "../../../ActionButton";

function Buttons({ left }: { left: number }) {
  const { pending } = useFormStatus();
  return (
    <div className="button-row">
      <button type="submit" name="finish" value="yes" className="btn" disabled={pending}>
        {left === 0 ? "Finish Check" : `Finish Check (${left} not checked)`}
      </button>
      <button type="submit" className="btn btn-secondary" disabled={pending}>
        Save Progress
      </button>
    </div>
  );
}

export function CheckForm({ save, finish, items, ticked, problems }: { save: Action; finish: Action; items: Item[]; ticked: string[]; problems: string | null }) {
  const [{ problem, note }, run] = useHubForm((last, formData) => (formData.has("finish") ? finish : save)(last, formData));
  const [chosen, setChosen] = useState(ticked);
  const checked = items.filter((item) => chosen.includes(item.key)).length;
  const trucks = Array.from(new Set(items.map((item) => item.truck)));

  return (
    <form
      action={run}
      className="card stack"
      // Enter on a box would press the first button and finish the check.
      onKeyDown={(event) => event.key === "Enter" && event.target instanceof HTMLInputElement && event.preventDefault()}
    >
      {items.map((item) => (
        <input key={item.key} type="hidden" name="shown" value={item.key} />
      ))}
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
        note && (
          <p className="notice notice-success" role="status">
            {note}
          </p>
        )
      )}
      <Buttons left={items.length - checked} />
    </form>
  );
}
