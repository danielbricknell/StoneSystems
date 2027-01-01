"use client";

import { useRef } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { NEED_URGENCIES, URGENCY_LABELS } from "@/lib/needs";
import { MAX_COUNT } from "@/lib/supplies";
import { useHubForm, type Action } from "../ActionButton";

export function NeedForm({ action, types }: { action: Action; types: string[] }) {
  const [{ problem, saved }, send] = useHubForm(action);
  // The same one until it's saved, so trying again without signal can't ask twice.
  const id = useRef({ for: -1, value: "" });
  const sendOnce = (formData: FormData) => {
    if (id.current.for !== saved) id.current = { for: saved, value: crypto.randomUUID() };
    formData.set("id", id.current.value);
    send(formData);
  };
  return (
    <form action={sendOnce} className="card stack">
      {problem && (
        <p className="notice notice-danger" role="alert">
          {problem}
        </p>
      )}
      {saved > 0 && !problem && (
        <p className="notice notice-success" role="status">
          Request sent.
        </p>
      )}
      {/* Keyed so the boxes are empty again after each one sent. */}
      <div key={saved} className="stack">
        <div className="tool-fields">
          <label className="field">
            <span>What do you need? *</span>
            <input name="what" required maxLength={200} />
          </label>
          <label className="field">
            <span>Type *</span>
            <select name="type" required>
              {types.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>How many</span>
            <input name="quantity" type="number" inputMode="numeric" min={1} max={MAX_COUNT} step={1} />
          </label>
          <label className="field">
            <span>How soon</span>
            <select name="urgency">
              {NEED_URGENCIES.map((urgency) => (
                <option key={urgency} value={urgency}>
                  {URGENCY_LABELS[urgency]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Notes</span>
          <textarea name="notes" rows={2} maxLength={1000} />
        </label>
      </div>
      <div>
        <SubmitButton>Send Request</SubmitButton>
      </div>
    </form>
  );
}
