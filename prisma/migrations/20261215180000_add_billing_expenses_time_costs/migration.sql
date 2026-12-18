-- Numbers, tax and discounts, invoice lines, payments, expenses, time
-- categories, labor cost and office-entered requests.
-- Only adds: no table, column or row is removed, so the version of the app
-- that's live while this runs keeps working.

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('percent', 'amount');

-- AlterEnum
ALTER TYPE "ServiceRequestSource" ADD VALUE 'office';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "labor_cost_per_hour" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "discount_type" "DiscountType",
ADD COLUMN     "discount_value" DECIMAL(12,2),
ADD COLUMN     "number" INTEGER,
ADD COLUMN     "tax_name" TEXT,
ADD COLUMN     "tax_rate" DECIMAL(7,4);

-- AlterTable
ALTER TABLE "job_line_items" ADD COLUMN     "taxable" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "unit_cost" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "discount_type" "DiscountType",
ADD COLUMN     "discount_value" DECIMAL(12,2),
ADD COLUMN     "number" INTEGER,
ADD COLUMN     "tax_name" TEXT,
ADD COLUMN     "tax_rate" DECIMAL(7,4);

-- AlterTable
ALTER TABLE "quote_line_items" ADD COLUMN     "taxable" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "unit_cost" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "service_requests" ADD COLUMN     "converted_quote_id" UUID,
ADD COLUMN     "created_by" UUID,
ADD COLUMN     "property_id" UUID,
ADD COLUMN     "title" TEXT;

-- AlterTable
ALTER TABLE "time_entries" ADD COLUMN     "category" TEXT,
ADD COLUMN     "labor_rate" DECIMAL(10,2),
ALTER COLUMN "job_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "discount_type" "DiscountType",
ADD COLUMN     "discount_value" DECIMAL(12,2),
ADD COLUMN     "due_date" TEXT,
ADD COLUMN     "issue_date" TEXT,
ADD COLUMN     "message" TEXT,
ADD COLUMN     "number" INTEGER,
ADD COLUMN     "subject" TEXT,
ADD COLUMN     "tax_name" TEXT,
ADD COLUMN     "tax_rate" DECIMAL(7,4),
ADD COLUMN     "terms_days" INTEGER;

-- CreateTable
CREATE TABLE "invoice_line_items" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "inventory_item_id" UUID,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "line_total" DECIMAL(12,2) NOT NULL,
    "taxable" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoice_line_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" TEXT NOT NULL,
    "paid_on" TEXT NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "recorded_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "job_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "spent_on" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "receipt_url" TEXT,
    "entered_by" UUID NOT NULL,
    "reimburse_to_id" UUID,
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- Number existing jobs, quotes and invoices in the order they were created,
-- then count on from there.
UPDATE "jobs" SET "number" = n.rn
FROM (SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS rn FROM "jobs") n
WHERE "jobs"."id" = n."id";
CREATE SEQUENCE "jobs_number_seq" AS integer OWNED BY "jobs"."number";
SELECT setval('"jobs_number_seq"', (SELECT coalesce(max("number"), 0) + 1 FROM "jobs"), false);
ALTER TABLE "jobs" ALTER COLUMN "number" SET DEFAULT nextval('"jobs_number_seq"'), ALTER COLUMN "number" SET NOT NULL;

UPDATE "quotes" SET "number" = n.rn
FROM (SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS rn FROM "quotes") n
WHERE "quotes"."id" = n."id";
CREATE SEQUENCE "quotes_number_seq" AS integer OWNED BY "quotes"."number";
SELECT setval('"quotes_number_seq"', (SELECT coalesce(max("number"), 0) + 1 FROM "quotes"), false);
ALTER TABLE "quotes" ALTER COLUMN "number" SET DEFAULT nextval('"quotes_number_seq"'), ALTER COLUMN "number" SET NOT NULL;

UPDATE "invoices" SET "number" = n.rn
FROM (SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS rn FROM "invoices") n
WHERE "invoices"."id" = n."id";
CREATE SEQUENCE "invoices_number_seq" AS integer OWNED BY "invoices"."number";
SELECT setval('"invoices_number_seq"', (SELECT coalesce(max("number"), 0) + 1 FROM "invoices"), false);
ALTER TABLE "invoices" ALTER COLUMN "number" SET DEFAULT nextval('"invoices_number_seq"'), ALTER COLUMN "number" SET NOT NULL;

-- Existing invoices get their job's title, the day they were made as issue date
-- (drafts are dated when they're sent) and their own copy of the lines. No due
-- date is made up for them.
UPDATE "invoices" i SET
  "subject" = j."title",
  "issue_date" = CASE WHEN i."status" = 'draft' THEN NULL
    ELSE to_char(i."created_at" AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') END
FROM "jobs" j WHERE j."id" = i."job_id";

-- The job's lines, when they still add up to what was invoiced.
INSERT INTO "invoice_line_items"
  ("id", "invoice_id", "inventory_item_id", "description", "quantity", "unit_price", "line_total", "created_at", "updated_at")
SELECT gen_random_uuid(), i."id", l."inventory_item_id", l."description", l."quantity", l."unit_price", l."line_total", l."created_at", CURRENT_TIMESTAMP
FROM "invoices" i
JOIN "job_line_items" l ON l."job_id" = i."job_id"
WHERE i."total" = (SELECT sum(x."line_total") FROM "job_line_items" x WHERE x."job_id" = i."job_id");

-- Otherwise one line for the invoiced total, so the amount never changes.
INSERT INTO "invoice_line_items"
  ("id", "invoice_id", "description", "quantity", "unit_price", "line_total", "created_at", "updated_at")
SELECT gen_random_uuid(), i."id", coalesce(i."subject", 'Work completed'), 1, i."total", i."total", i."created_at", CURRENT_TIMESTAMP
FROM "invoices" i
WHERE coalesce(i."total", 0) <> 0
  AND NOT EXISTS (SELECT 1 FROM "invoice_line_items" x WHERE x."invoice_id" = i."id");

-- CreateIndex
CREATE INDEX "invoice_line_items_invoice_id_idx" ON "invoice_line_items"("invoice_id");

-- CreateIndex
CREATE INDEX "payments_invoice_id_idx" ON "payments"("invoice_id");

-- CreateIndex
CREATE INDEX "expenses_job_id_idx" ON "expenses"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_number_key" ON "jobs"("number");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_number_key" ON "quotes"("number");

-- CreateIndex
CREATE UNIQUE INDEX "service_requests_converted_quote_id_key" ON "service_requests"("converted_quote_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_number_key" ON "invoices"("number");

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_converted_quote_id_fkey" FOREIGN KEY ("converted_quote_id") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line_items" ADD CONSTRAINT "invoice_line_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line_items" ADD CONSTRAINT "invoice_line_items_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_reimburse_to_id_fkey" FOREIGN KEY ("reimburse_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

