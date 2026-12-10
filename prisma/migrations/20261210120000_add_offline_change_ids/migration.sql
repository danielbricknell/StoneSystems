-- Offline notes and clock in/out (all new columns are optional; no existing
-- data changes).
ALTER TABLE "job_notes" ADD COLUMN "client_change_id" TEXT;
CREATE UNIQUE INDEX "job_notes_client_change_id_key" ON "job_notes"("client_change_id");

ALTER TABLE "time_entries" ADD COLUMN "clock_in_change_id" TEXT;
ALTER TABLE "time_entries" ADD COLUMN "clock_out_change_id" TEXT;
ALTER TABLE "time_entries" ADD COLUMN "review_reason" TEXT;
CREATE UNIQUE INDEX "time_entries_clock_in_change_id_key" ON "time_entries"("clock_in_change_id");
CREATE UNIQUE INDEX "time_entries_clock_out_change_id_key" ON "time_entries"("clock_out_change_id");
