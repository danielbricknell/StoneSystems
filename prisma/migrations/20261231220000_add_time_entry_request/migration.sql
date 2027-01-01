-- Time on a request's assessment. Adds one empty column; nothing existing changes.
ALTER TABLE "time_entries" ADD COLUMN "request_id" UUID;
CREATE INDEX "time_entries_request_id_idx" ON "time_entries"("request_id");
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "service_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
