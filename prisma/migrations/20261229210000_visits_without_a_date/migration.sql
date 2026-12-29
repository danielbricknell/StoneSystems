-- A visit can be added now and given its date later, as in Jobber
-- ("Unscheduled"). It has both times or neither. No existing visit changes.
ALTER TABLE "appointments" ALTER COLUMN "start_time" DROP NOT NULL;
ALTER TABLE "appointments" ALTER COLUMN "end_time" DROP NOT NULL;
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_both_times_or_neither" CHECK (("start_time" IS NULL) = ("end_time" IS NULL));
