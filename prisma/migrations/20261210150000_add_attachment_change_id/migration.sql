-- Offline photos: the phone's id for each upload (optional; no existing data
-- changes).
ALTER TABLE "job_attachments" ADD COLUMN "client_change_id" TEXT;
CREATE UNIQUE INDEX "job_attachments_client_change_id_key" ON "job_attachments"("client_change_id");
