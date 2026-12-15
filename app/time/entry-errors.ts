// Messages for time entries that couldn't be saved, by ?error= code.
export const TIME_ENTRY_ERRORS: Record<string, string> = {
  missing: "Choose a team member, a job or category, and a start time.",
  end: "Add an end time. It has to be after the start.",
  future: "Time can't be in the future.",
  break: "The break can't be longer than the time worked.",
  overlap: "That overlaps another time entry for the same person.",
  open: "They're already clocked in. Clock them out first.",
};
