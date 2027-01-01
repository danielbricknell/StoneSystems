"use client";

import { useFormState } from "react-dom";
import { SubmitButton } from "@/components/SubmitButton";
import type { FormResult } from "./actions";

type Choice = { id: string; name: string };

/** Adds a tool, or changes one (`tool`). Without `places` it goes in the truck it's shown under. */
export function ToolForm({
  action,
  tool,
  next,
  places,
  placeLabel,
  people,
}: {
  action: (last: FormResult, formData: FormData) => Promise<FormResult>;
  tool?: { number: string; description: string; depotId: string };
  next?: string; // the number a blank one becomes
  places?: Choice[];
  placeLabel?: string;
  people?: { id: string; fullName: string }[];
}) {
  const [{ problem, saved }, save] = useFormState(action, { problem: null, saved: 0 });
  return (
    <form action={save} className="card stack">
      {problem && (
        <p className="notice notice-danger" role="alert">
          {problem}
        </p>
      )}
      {saved > 0 && !problem && (
        <p className="notice notice-success" role="status">
          Tool added.
        </p>
      )}
      {/* Keyed so the boxes are empty again after each one added. */}
      <div key={saved} className="tool-fields">
        <label className="field">
          <span>Number{tool ? " *" : ""}</span>
          <input name="number" required={!!tool} maxLength={30} defaultValue={tool?.number} placeholder={next} />
          {!tool && <span className="meta">Leave blank for {next}.</span>}
        </label>
        <label className="field">
          <span>Description *</span>
          <input name="description" required maxLength={200} defaultValue={tool?.description} />
        </label>
        {places && (
          <label className="field">
            <span>{placeLabel} *</span>
            <select name="depotId" required defaultValue={tool?.depotId ?? places[0]?.id}>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {people && (
          <label className="field">
            <span>Who has it now</span>
            <select name="holderId" defaultValue="">
              <option value="">Available</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.fullName}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div>
        <SubmitButton>{tool ? "Save Changes" : "Add Tool"}</SubmitButton>
      </div>
    </form>
  );
}
