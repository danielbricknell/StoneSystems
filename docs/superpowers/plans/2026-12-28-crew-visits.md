# Crew visits: plan and log

Spec: `docs/superpowers/specs/2026-12-28-crew-visits-design.md`

- [x] Migration, `AppointmentMember`, `lib/visits.ts` with tests
- [x] Job form, New Visit, Edit Visit, complete
- [x] Schedule: crew chips, Unassigned row, Anytime, drag and drop
- [x] My Visits, work pack, offline sync
- [x] Home, customer page, deactivating a person, backup restore
- [x] Migration tested on visits booked the old way
- [x] Click test, full build, PR

## Log
- **2026-12-28** Built on `claude/crew-visits`.
  - The migration first combined upcoming visits booked once per person. Connor decided against it (Jobber doesn't), so
    that step was removed before going live. Retested on 11 visits booked the old way: all 11 kept, each with its person.
  - A backup made before the migration, restored into an empty database, kept everyone on their visits
    (`scripts/restore-backup.ts` fills in the team).
  - Click-tested in the local preview: drag a crew to another day, swap one person, drop on someone already on the visit
    (refused), take someone off, book onto "Unassigned" and assign, Anytime in Day view, New Job with and without a
    visit, New Visit, Edit Visit, complete and mark incomplete, backwards times (refused), delete, filters, home,
    customer page, My Visits at phone width.
  - Offline was simulated in the browser (not on a real phone): crew and instructions shown, completed offline, synced.
    Someone not on the visit can't complete it.
- **2026-12-28** Stock on split invoices: the client is happy with parts coming off stock when invoiced, since they're
  allocated to that job. No change needed.

## Later
- Remove the unused `appointments.user_id` column once no backups from before this change are needed (30 days by default).
