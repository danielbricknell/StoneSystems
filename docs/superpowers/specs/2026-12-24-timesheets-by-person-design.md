# Timesheets by person, and "Office" instead of "Depot"

Asked for by the client, 2026-12-24: "we don't need to do timesheets by pay period. I prefer it by person. Change the word Depot to Office". Connor chose option 1 (approve per person) in chat the same day.

## What changes

- **Timesheets → By person** replaces the Pay period tab. Pick a team member and any dates (or This week, Last week, This month, Last month) to see their entries by day with totals, then approve or export just their time.
- With nobody picked it lists the team with hours, breaks and how many entries still need approving, since the pay period page was the only place that showed.
- Export Everyone (CSV) on that list exports the whole team for the chosen dates (added at Connor's request).
- Approving covers finished, pending entries clocked in on those Eastern days. Entries added or changed after the page was opened stay pending, and the page says so. Running timers are never approved.
- The pay period setting is gone. Nothing is deleted: the `pay_periods` table and past approvals stay, with no migration.
- **Office** replaces **Depot** in all wording and page addresses. The code and database keep the name `Depot`. The list still holds vans, marked Vehicle.
- `/depots` and `/time/pay-period` redirect to the new pages.

## Approaches considered

1. **Approve per person (chosen).** Keeps approval, which locks time against crew edits.
2. No approval step. Simpler, but anyone could change their time after it was checked.

Jobber approves a whole pay period at once, so this differs from Jobber on purpose.
