-- Whether time on a job was tracked on one of its visits, or only on the job: Team productivity shares revenue by it.
ALTER TABLE "time_entries" ADD COLUMN "on_visit" BOOLEAN NOT NULL DEFAULT false;

-- Time made here with a timer counts as on the visit. Time copied from Jobber says so itself: it carries the visit's title.
UPDATE "time_entries" SET "on_visit" = true
WHERE "job_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "testing_links" l
    WHERE l."kind" = 'time' AND l."local_id" = "time_entries"."id" AND COALESCE(TRIM(l."data"->>'label'), '') = ''
  );
