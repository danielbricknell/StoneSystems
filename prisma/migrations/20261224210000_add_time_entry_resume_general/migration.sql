-- Whether General time starts again when this timer is stopped (new column,
-- false for all existing time; no existing data changes).
ALTER TABLE "time_entries" ADD COLUMN "resume_general" BOOLEAN NOT NULL DEFAULT false;
