"use client";

import { useFormState } from "react-dom";
import { SubmitButton } from "@/components/SubmitButton";
import { MAX_COUNT } from "@/lib/supplies";
import { START, type Action } from "../ActionButton";

/** Names to choose from while typing. Once on a page, for every SupplyForm on it. */
export function ItemNames({ names }: { names: string[] }) {
  return (
    <datalist id="item-names">
      {names.map((name) => (
        <option key={name} value={name} />
      ))}
    </datalist>
  );
}

/** Adds a supply to a truck, or changes one (`supply`). */
export function SupplyForm({
  action,
  supply,
  alertBelow,
}: {
  action: Action;
  supply?: { name: string; unit: string | null };
  alertBelow: number;
}) {
  const [{ problem, saved, note }, save] = useFormState(action, START);
  return (
    <form action={save} className="card stack">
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
      {/* Keyed so the boxes are empty again after each one added. */}
      <div key={saved} className="tool-fields">
        <label className="field">
          <span>Supply *</span>
          <input name="name" required maxLength={100} list="item-names" autoComplete="off" defaultValue={supply?.name} />
          <span className="meta">From Products &amp; Services, or type another name.</span>
        </label>
        {!supply && (
          <label className="field">
            <span>In the truck now *</span>
            <input name="count" type="number" inputMode="numeric" required min={0} max={MAX_COUNT} step={1} defaultValue={0} />
          </label>
        )}
        <label className="field">
          <span>Alert below *</span>
          <input name="alertBelow" type="number" inputMode="numeric" required min={0} max={MAX_COUNT} step={1} defaultValue={alertBelow} />
        </label>
        <label className="field">
          <span>Unit</span>
          <input name="unit" maxLength={20} placeholder="boxes" defaultValue={supply?.unit ?? ""} />
        </label>
      </div>
      {!supply && (
        <label key={`all:${saved}`} className="check-line">
          <input type="checkbox" name="all" /> Add to all trucks
        </label>
      )}
      <div>
        <SubmitButton>{supply ? "Save Changes" : "Add Supply"}</SubmitButton>
      </div>
    </form>
  );
}
