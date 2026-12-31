-- How a recurring job is billed: per visit or a fixed price, and how often.
ALTER TABLE "jobs" ADD COLUMN "billing" JSONB;

-- The day the work on an invoice line was done.
ALTER TABLE "invoice_line_items" ADD COLUMN "service_date" TEXT;

-- When to invoice a recurring job. Done once it has an invoice that isn't void, or was dismissed.
CREATE TABLE "job_invoice_reminders" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "due_on" TEXT NOT NULL,
    "appointment_id" UUID,
    "invoice_id" UUID,
    "dismissed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_invoice_reminders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "job_invoice_reminders_appointment_id_key" ON "job_invoice_reminders"("appointment_id");
CREATE INDEX "job_invoice_reminders_job_id_idx" ON "job_invoice_reminders"("job_id");
CREATE INDEX "job_invoice_reminders_invoice_id_idx" ON "job_invoice_reminders"("invoice_id");
ALTER TABLE "job_invoice_reminders" ADD CONSTRAINT "job_invoice_reminders_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_invoice_reminders" ADD CONSTRAINT "job_invoice_reminders_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_invoice_reminders" ADD CONSTRAINT "job_invoice_reminders_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The visits an invoice bills.
CREATE TABLE "_invoice_visits" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL
);
CREATE UNIQUE INDEX "_invoice_visits_AB_unique" ON "_invoice_visits"("A", "B");
CREATE INDEX "_invoice_visits_B_index" ON "_invoice_visits"("B");
ALTER TABLE "_invoice_visits" ADD CONSTRAINT "_invoice_visits_A_fkey" FOREIGN KEY ("A") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_invoice_visits" ADD CONSTRAINT "_invoice_visits_B_fkey" FOREIGN KEY ("B") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
