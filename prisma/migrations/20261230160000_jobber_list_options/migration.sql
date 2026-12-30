-- The options Jobber's lists have and ours didn't. Only adds; the next
-- migration uses them (Postgres can't use a new value in the same transaction).
ALTER TYPE "JobType" ADD VALUE 'one_off';
ALTER TYPE "JobType" ADD VALUE 'recurring';
ALTER TYPE "QuoteStatus" ADD VALUE 'changes_requested';
ALTER TYPE "ServiceRequestStatus" ADD VALUE 'archived';
ALTER TYPE "InvoiceStatus" ADD VALUE 'bad_debt';

ALTER TABLE "customers" ADD COLUMN "archived_at" TIMESTAMP(3);
