-- What a copied record was taxed and billed, to the cent, when working it out gives something else.
ALTER TABLE "quotes" ADD COLUMN "tax_amount" DECIMAL(12,2);
ALTER TABLE "jobs" ADD COLUMN "tax_amount" DECIMAL(12,2);
ALTER TABLE "invoices" ADD COLUMN "billed_total" DECIMAL(12,2);
