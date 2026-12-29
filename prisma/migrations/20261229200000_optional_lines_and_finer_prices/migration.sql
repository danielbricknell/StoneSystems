-- Optional quote lines, as in Jobber: the customer can take them or leave
-- them, and only the chosen ones count. Every existing line stays as it is.
ALTER TABLE "quote_line_items" ADD COLUMN "optional" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "quote_line_items" ADD COLUMN "selected" BOOLEAN NOT NULL DEFAULT true;

-- Prices and costs of one keep up to 4 decimals ($0.4125 a foot). Amounts of
-- money stay in cents. No existing price changes.
ALTER TABLE "quote_line_items" ALTER COLUMN "unit_price" TYPE DECIMAL(14,4), ALTER COLUMN "unit_cost" TYPE DECIMAL(14,4);
ALTER TABLE "job_line_items" ALTER COLUMN "unit_price" TYPE DECIMAL(14,4), ALTER COLUMN "unit_cost" TYPE DECIMAL(14,4);
ALTER TABLE "invoice_line_items" ALTER COLUMN "unit_price" TYPE DECIMAL(14,4);
ALTER TABLE "inventory_items" ALTER COLUMN "unit_price" TYPE DECIMAL(14,4), ALTER COLUMN "unit_cost" TYPE DECIMAL(14,4);
