// Who's on a visit: any number of people, or nobody yet. Sends userIds.
export function TeamPicker({
  team,
  selected = [],
  onChange,
  what = "visit",
}: {
  team: { id: string; fullName: string }[];
  selected?: string[];
  onChange?: (id: string, on: boolean) => void;
  what?: "visit" | "assessment";
}) {
  return (
    <fieldset className="field plain-fieldset">
      <legend className="field-label">Team</legend>
      <div className="checkbox-list">
        {team.map((person) => (
          <label key={person.id} className="field-inline">
            <input
              type="checkbox"
              name="userIds"
              value={person.id}
              defaultChecked={selected.includes(person.id)}
              onChange={onChange && ((event) => onChange(person.id, event.target.checked))}
            />{" "}
            {person.fullName}
          </label>
        ))}
      </div>
      <p className="meta">Pick nobody to leave the {what} unassigned.</p>
    </fieldset>
  );
}
