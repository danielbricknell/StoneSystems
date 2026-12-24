# Approve time, made obvious

Asked for by Connor, 2026-12-24, after asking whether a newcomer would work out how approving time works. It worked, but nothing pointed to it or explained it.

- The **By person** tab is now **Approve time**, with the number of people waiting. The address is still `/time/by-person`.
- **Home** tells people who approve time how many people have time to approve from before today. Today is left out, so it doesn't nag during the working day.
- The page opens on **All to approve** when time from before this week is waiting, otherwise on this week.
- Each person shows **Review & approve**, **Approved ✓**, **No time** or **Not finished** (only a running timer).
- One line says what approving does: staff can't change approved time.
- Entries can be approved **one row at a time**, or all together. The row buttons are also on Timesheets → Day.
- **Needs review** entries are left out of Approve All. **Looks right** approves one; Edit fixes it. The reason stays on the entry as "Checked: ...", so nothing is lost and undoing brings the flag back.
- **Undo** on the message reverses that approval only. Each approved row has **Undo approval**.
- **Next person** goes to the next one with time waiting in these dates.
- Edit on this page comes back to the same person and dates.
- If a phone sends a late clock-out for time that's already approved, the entry goes back to "To approve" and needs review.

No database change and no new settings.
