# General timer

Asked for by Connor, 2026-12-24: staff should be able to start a timer that isn't for a job, switching both ways like Jobber, as long as it's clear they're still timing so they don't forget to clock out.

## What it does

- **Clock In on Home** (and My Visits) starts General time with one tap.
- **General** is always in "Job or category" and preselected for Clock In and New Entry. It's built in, not one of the categories in Settings, because timers fall back to it. It counts as worked hours and is never billable.
- **One timer at a time.** Starting a timer stops the one that's running, at the same moment. A job timer started from General goes back to General when it's stopped. Moving from job to job keeps that.
- **Clock Out always means off the clock.** A job timer that will go back to General says **Stop Timer** instead.
- **A green bar on every page** shows the running timer with Clock Out. After Stop Timer, a message says General time is running again.
- Correcting a job's start time also moves the end of the General time it stopped, as long as that isn't approved yet and the new start is after General began.
- A timer left on from an earlier day and then stopped by a switch is marked "Needs review".

## Offline

My Visits does the same switching without signal. Stop Timer and Clock Out are sent as one change (`then: "general"` or `"off"`). The General entry it starts gets that change's id as its clock-in id, so later changes can point to it and a resend adds nothing twice. Changes that clash with another device are saved and marked "Needs review".

## Data

`time_entries.resume_general` (new column, false for existing time) remembers that a timer was started from General.

## Different from Jobber

- Jobber's help only describes the restart of General for its phone app; here it works everywhere.
- The bar on every page and the Stop Timer wording are ours, so nobody forgets they're on the clock.
