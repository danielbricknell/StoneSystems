-- Crew visits: one visit can have several people (or nobody yet), its own
-- instructions, and no set time ("Anytime").
ALTER TABLE "appointments" ADD COLUMN "all_day" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "appointments" ADD COLUMN "instructions" TEXT;

CREATE TABLE "appointment_team" (
    "appointment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "appointment_team_pkey" PRIMARY KEY ("appointment_id", "user_id")
);
CREATE INDEX "appointment_team_user_id_idx" ON "appointment_team"("user_id");
ALTER TABLE "appointment_team" ADD CONSTRAINT "appointment_team_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "appointment_team" ADD CONSTRAINT "appointment_team_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Upcoming visits booked once per person become one visit: same job, exactly
-- the same start, end and status. The one made first is kept. Visits that have
-- started, or are completed, stay as they are.
CREATE TEMPORARY TABLE "visit_merge" ON COMMIT DROP AS
SELECT "id", "user_id", first_value("id") OVER (
    PARTITION BY "job_id", "start_time", "end_time", "status" ORDER BY "created_at", "id"
  ) AS "keep_id"
FROM "appointments"
WHERE "start_time" > (now() AT TIME ZONE 'UTC') AND "status" NOT IN ('done', 'no_show');

INSERT INTO "appointment_team" ("appointment_id", "user_id")
SELECT DISTINCT coalesce(m."keep_id", a."id"), a."user_id"
FROM "appointments" a LEFT JOIN "visit_merge" m ON m."id" = a."id";

DELETE FROM "appointments" a USING "visit_merge" m WHERE m."id" = a."id" AND m."id" <> m."keep_id";

-- The old single person is no longer used. The column stays for now, so the
-- version of the app that's live while this one is being built keeps working,
-- and so older backups can still be restored.
ALTER TABLE "appointments" DROP CONSTRAINT "appointments_user_id_fkey";
ALTER TABLE "appointments" ALTER COLUMN "user_id" DROP NOT NULL;
