"use client";

import { useFormState } from "react-dom";
import { SmallSubmit, START, type Action } from "./ActionButton";

/**
 * Who has a company tool. Managers choose anyone; crew get Sign out or Sign
 * in. It stays in place when someone else was first, so it can say so.
 */
export function ToolHold({
  action,
  toolName,
  holderId,
  me,
  people,
}: {
  action: Action;
  toolName: string;
  holderId: string | null;
  me: string;
  people: { id: string; fullName: string }[] | null; // null: not a manager
}) {
  const [{ problem, saved }, run] = useFormState(action, START);
  return (
    <form action={run} className="tool-action">
      <input type="hidden" name="from" value={holderId ?? ""} />
      {people ? (
        // Keyed so the box always shows who has it, also when a change was refused.
        <select
          key={`${holderId}:${saved}`}
          name="to"
          defaultValue={holderId ?? ""}
          aria-label={`Who has ${toolName}`}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        >
          <option value="">Available</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.fullName}
            </option>
          ))}
        </select>
      ) : (
        (holderId === null || holderId === me) && (
          <>
            <input type="hidden" name="to" value={holderId === me ? "" : me} />
            <SmallSubmit label={holderId === me ? "Sign in" : "Sign out"} secondary={holderId === me} />
          </>
        )
      )}
      {problem && <span role="alert" className="error-text">{problem}</span>}
    </form>
  );
}
