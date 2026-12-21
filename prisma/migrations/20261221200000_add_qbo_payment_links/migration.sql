-- Links payments to QuickBooks. Adds columns and an index; recorded_by may now
-- be empty (a payment that came from QuickBooks). No data is changed.
ALTER TABLE "payments" ADD COLUMN "qbo_payment_id" TEXT;
ALTER TABLE "payments" ADD COLUMN "qbo_realm_id" TEXT;
ALTER TABLE "payments" ADD COLUMN "qbo_sync_error" TEXT;
ALTER TABLE "payments" ALTER COLUMN "recorded_by" DROP NOT NULL;
CREATE UNIQUE INDEX "payments_qbo_realm_id_qbo_payment_id_invoice_id_key" ON "payments"("qbo_realm_id", "qbo_payment_id", "invoice_id");
