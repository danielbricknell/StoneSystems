-- Payment terms per customer, and terms that end with a month. Only adds empty columns.
CREATE TYPE "TermsEnd" AS ENUM ('month', 'next_month');
ALTER TABLE "invoices" ADD COLUMN "terms_end" "TermsEnd";
ALTER TABLE "customers" ADD COLUMN "terms_days" INTEGER, ADD COLUMN "terms_end" "TermsEnd";
