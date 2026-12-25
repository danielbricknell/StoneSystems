-- Progress invoices: a job can be split into several payments, each with its
-- own invoice. Adds a table and two links, and keeps invoice quantities to 4
-- decimals (a third of 1 is 0.3333). No data is changed.
CREATE TABLE "payment_schedule_items" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "percent" DECIMAL(7,4),
    "amount" DECIMAL(12,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_schedule_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payment_schedule_items_job_id_idx" ON "payment_schedule_items"("job_id");
ALTER TABLE "payment_schedule_items" ADD CONSTRAINT "payment_schedule_items_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "invoices" ADD COLUMN "payment_schedule_item_id" UUID;
CREATE INDEX "invoices_payment_schedule_item_id_idx" ON "invoices"("payment_schedule_item_id");
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_payment_schedule_item_id_fkey" FOREIGN KEY ("payment_schedule_item_id") REFERENCES "payment_schedule_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "invoice_line_items" ADD COLUMN "job_line_item_id" UUID;
ALTER TABLE "invoice_line_items" ADD COLUMN "is_catch_up" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "invoice_line_items_job_line_item_id_idx" ON "invoice_line_items"("job_line_item_id");
ALTER TABLE "invoice_line_items" ADD CONSTRAINT "invoice_line_items_job_line_item_id_fkey" FOREIGN KEY ("job_line_item_id") REFERENCES "job_line_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "invoice_line_items" ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(14,4);
