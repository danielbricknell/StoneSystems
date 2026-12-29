-- An invoice belongs to a customer, and can be for no job, one or several, as
-- in Jobber. Existing invoices keep their job, and get its customer and property.
ALTER TABLE "invoices" ADD COLUMN "customer_id" UUID;
ALTER TABLE "invoices" ADD COLUMN "property_id" UUID;
UPDATE "invoices" i SET "customer_id" = j."customer_id", "property_id" = j."property_id" FROM "jobs" j WHERE j."id" = i."job_id";
ALTER TABLE "invoices" ALTER COLUMN "customer_id" SET NOT NULL;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "invoices_customer_id_idx" ON "invoices"("customer_id");

CREATE TABLE "_invoice_jobs" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL
);
CREATE UNIQUE INDEX "_invoice_jobs_AB_unique" ON "_invoice_jobs"("A", "B");
CREATE INDEX "_invoice_jobs_B_index" ON "_invoice_jobs"("B");
ALTER TABLE "_invoice_jobs" ADD CONSTRAINT "_invoice_jobs_A_fkey" FOREIGN KEY ("A") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_invoice_jobs" ADD CONSTRAINT "_invoice_jobs_B_fkey" FOREIGN KEY ("B") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "_invoice_jobs" ("A", "B") SELECT "id", "job_id" FROM "invoices";

-- No longer used. It stays for now, so the version that's live while this one
-- is being built can still show invoices; a later migration removes it.
ALTER TABLE "invoices" ALTER COLUMN "job_id" DROP NOT NULL;
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_job_id_fkey";

-- The tax of a copied invoice, kept exactly as it was billed.
ALTER TABLE "invoices" ADD COLUMN "tax_amount" DECIMAL(12,2);
