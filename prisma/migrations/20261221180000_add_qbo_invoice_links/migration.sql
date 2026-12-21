-- Add-only: links from customers and invoices to the QuickBooks company they
-- were pushed to. Nothing existing is changed.
ALTER TABLE "customers" ADD COLUMN "qbo_realm_id" TEXT;
ALTER TABLE "customers" ADD COLUMN "qbo_name" TEXT;
ALTER TABLE "invoices" ADD COLUMN "qbo_realm_id" TEXT;
ALTER TABLE "invoices" ADD COLUMN "qbo_sync_error" TEXT;
