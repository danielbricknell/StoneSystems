-- Which company a read-only connection is for (QuickBooks needs it in every request).
ALTER TABLE "testing_connections" ADD COLUMN "account_id" TEXT;
