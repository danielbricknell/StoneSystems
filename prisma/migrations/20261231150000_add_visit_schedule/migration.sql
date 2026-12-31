-- A recurring job's schedule: when it starts, how it repeats and when it ends.
ALTER TABLE "jobs" ADD COLUMN "visit_schedule" JSONB;
