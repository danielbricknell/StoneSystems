"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import { SubmitButton } from "@/components/SubmitButton";
import { START, type Action } from "../../ActionButton";

type Auto = { title: string; instructions: string | null; repeats: string; day: number; checklist: string[]; truckTools: boolean; needsTruck: boolean };

const NEW: Auto = { title: "", instructions: null, repeats: "monthly", day: 1, checklist: [], truckTools: false, needsTruck: false };

export function AutoForm(props: { action: Action; auto?: Auto }) {
  const [{ problem, saved, note }, save] = useFormState(props.action, START);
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
      <Fields key={saved} auto={props.auto ?? NEW} />
      <div>
        <SubmitButton>{props.auto ? "Save Changes" : "Add Automatic Task"}</SubmitButton>
      </div>
    </form>
  );
}

function Fields({ auto }: { auto: Auto }) {
  const [repeats, setRepeats] = useState(auto.repeats);
  const [list, setList] = useState(auto.truckTools ? "tools" : "typed");
  return (
    <div className="stack">
      <label className="field">
        <span>Title *</span>
        <input name="title" required maxLength={200} defaultValue={auto.title} />
      </label>
      <label className="field">
        <span>Instructions</span>
        <textarea name="instructions" rows={2} maxLength={2000} defaultValue={auto.instructions ?? ""} />
      </label>
      <div className="tool-fields">
        <label className="field">
          <span>Repeats</span>
          <select name="repeats" value={repeats} onChange={(event) => setRepeats(event.target.value)}>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
        {repeats === "monthly" && (
          <label className="field">
            <span>Day of the month *</span>
            <input name="day" type="number" inputMode="numeric" required min={1} max={31} step={1} defaultValue={auto.day} />
          </label>
        )}
        <label className="field">
          <span>Checklist</span>
          <select name="list" value={list} onChange={(event) => setList(event.target.value)}>
            <option value="typed">Typed below</option>
            <option value="tools">The tools in their truck</option>
          </select>
        </label>
        {list === "typed" && (
          <label className="field">
            <span>Who gets it</span>
            <select name="who" defaultValue={auto.needsTruck ? "truck" : "everyone"}>
              <option value="everyone">Everyone</option>
              <option value="truck">People with a truck</option>
            </select>
          </label>
        )}
      </div>
      {list === "typed" ? (
        <label className="field">
          <span>Checklist, one thing per line</span>
          <textarea name="checklist" rows={6} defaultValue={auto.checklist.join("\n")} />
        </label>
      ) : (
        <p className="meta">Everyone with a truck gets the tools listed for it, always up to date.</p>
      )}
    </div>
  );
}
