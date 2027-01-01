"use client";

import { useFormState } from "react-dom";
import { SubmitButton } from "@/components/SubmitButton";
import { REPEAT_LABELS, REPEATS, type TaskInput } from "@/lib/tasks";
import { START, type Action } from "../ActionButton";

type Option = { value: string; label: string };

/** Adds a task, or changes one. `assign`: whose list, only for managers. */
export function TaskForm({
  action,
  task,
  dueOn,
  assign,
}: {
  action: Action;
  task?: TaskInput;
  dueOn: string;
  assign?: { value: string; options: Option[] };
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
      <div key={saved} className="stack">
        <label className="field">
          <span>Title *</span>
          <input name="title" required maxLength={200} defaultValue={task?.title} />
        </label>
        <label className="field">
          <span>Instructions</span>
          <textarea name="instructions" rows={2} maxLength={2000} defaultValue={task?.instructions ?? ""} />
        </label>
        <div className="tool-fields">
          <label className="field">
            <span>{task && task.repeats !== "never" ? "Next due *" : "Due *"}</span>
            <input name="dueOn" type="date" required defaultValue={dueOn} />
          </label>
          <label className="field">
            <span>Repeats</span>
            <select name="repeats" defaultValue={task?.repeats ?? "never"}>
              {REPEATS.map((repeat) => (
                <option key={repeat} value={repeat}>
                  {REPEAT_LABELS[repeat]}
                </option>
              ))}
            </select>
          </label>
          {assign && (
            <label className="field">
              <span>Assign</span>
              <select name="assign" defaultValue={assign.value}>
                {assign.options.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label className="field">
          <span>Checklist, one thing per line</span>
          <textarea name="checklist" rows={4} defaultValue={task?.checklist.join("\n")} />
        </label>
      </div>
      <div>
        <SubmitButton>{task ? "Save Changes" : "Add Task"}</SubmitButton>
      </div>
    </form>
  );
}
