-- Moves existing records to Jobber's options. Copied ones take what Jobber said.
ALTER TABLE "jobs" ALTER COLUMN "type" SET DEFAULT 'one_off';
UPDATE "jobs" SET "type" = 'one_off';
UPDATE "jobs" j SET "type" = 'recurring' FROM "testing_links" l
  WHERE l."kind" = 'job' AND l."local_id" = j."id" AND l."data"->>'jobType' = 'RECURRING';

UPDATE "quotes" SET "status" = 'expired' WHERE "status" = 'declined';
UPDATE "quotes" q SET "status" = 'changes_requested' FROM "testing_links" l
  WHERE l."kind" = 'quote' AND l."local_id" = q."id" AND q."status" = 'sent' AND l."data"->>'quoteStatus' = 'changes_requested';

UPDATE "service_requests" r SET "status" = 'archived' FROM "testing_links" l
  WHERE l."kind" = 'request' AND l."local_id" = r."id" AND r."status" = 'reviewed' AND l."data"->>'requestStatus' = 'archived';
UPDATE "service_requests" SET "status" = 'archived' WHERE "status" = 'spam';
UPDATE "service_requests" SET "status" = 'new' WHERE "status" = 'reviewed';

UPDATE "invoices" i SET "status" = 'bad_debt' FROM "testing_links" l
  WHERE l."kind" = 'invoice' AND l."local_id" = i."id" AND i."status" IN ('sent', 'overdue') AND l."data"->>'invoiceStatus' = 'bad_debt';

UPDATE "appointments" SET "status" = 'scheduled' WHERE "status" IN ('confirmed', 'en_route');
UPDATE "appointments" SET "status" = 'done' WHERE "status" = 'no_show';
