# Edit start time, and the "Edited" label

Asked for by Connor, 2026-12-24: staff should be able to fix their start time if they forgot to clock in, and managers should be able to see that it was changed.

- Staff could already edit their own unapproved time from Timesheets → Day → Edit. An **Edit start time** link now sits beside the running timer on Timesheets, the job page and My Visits, and saving goes back to that page.
- My Visits needs signal for this; a clock-in made offline can be edited once it has synced.
- `time_entries.original_clock_in` (new, empty column) keeps the first start time once someone changes it. It stays the same through later edits and clears if the time is put back.
- The label shows **Edited** and "was 11:26 AM" on Timesheets (Day) and By person. It appears whoever made the change, including a manager.
- Changes made before this was released aren't labelled.

Jobber lets people edit their own time only with the "Track, manually enter, and edit their own time" permission. Here everyone can; per-person permissions are in the team permissions proposal.
