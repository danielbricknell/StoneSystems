-- The parts of a tax rate (state, county, ...): as in Jobber each is rounded by itself.
ALTER TABLE "quotes" ADD COLUMN "tax_parts" DECIMAL(7,4)[] DEFAULT ARRAY[]::DECIMAL(7,4)[];
ALTER TABLE "jobs" ADD COLUMN "tax_parts" DECIMAL(7,4)[] DEFAULT ARRAY[]::DECIMAL(7,4)[];
ALTER TABLE "invoices" ADD COLUMN "tax_parts" DECIMAL(7,4)[] DEFAULT ARRAY[]::DECIMAL(7,4)[];

-- Which of Jobber's two discount rules an invoice uses. It keeps the one it was made with.
ALTER TABLE "invoices" ADD COLUMN "shared_discount" BOOLEAN NOT NULL DEFAULT true;

-- A property's own tax rate, one of those in Settings; empty means the default.
ALTER TABLE "properties" ADD COLUMN "tax_rate_id" TEXT;
