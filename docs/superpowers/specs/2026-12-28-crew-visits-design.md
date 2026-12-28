# Crew visits: design

Approved by Connor on 28 Dec 2026, including unassigned and Anytime visits. Checked against 60 real Jobber visits (view
only): each has one crew, one set of instructions and one completion.

**Why:** the app booked one visit per person, so a crew's visit had to be moved or completed once for everybody.

## What it does
- A visit has one time, one status, its own instructions and any number of people, or nobody yet ("Unassigned").
- Moving, editing or completing it does so for everyone. The office can complete any visit; a technician one they're on.
- **Schedule:** shown in each person's row, plus an "Unassigned" row. Dragging to another row swaps only that person;
  dragging to "Unassigned" takes that person off. The new day and time apply to the whole crew.
- **Anytime:** no set time, one or more whole Eastern days. Dragging keeps it Anytime.
- **My Visits:** who else is going, the visit's instructions, also offline. Timesheets stay per person.
- **Existing visits** stay as they are, each with its one person. Nothing is ever combined automatically, even visits for
  the same job at the same time: Jobber doesn't either (Connor, 28 Dec 2026).

## Approaches
1. **A team list on each visit (chosen).** One record, so it can't get out of step.
2. Keep one record per person and link them with a group id. Smaller change, but every edit has to be copied to all.

## My calls
- The old person column stays in the database, unused: the live app keeps working while the new one deploys, and older
  backups can still be restored with the right people.
- A new job given dates but nobody gets an unassigned visit, as in Jobber.

## Not included
- Arrival windows, visit titles, checklists, named crews.
