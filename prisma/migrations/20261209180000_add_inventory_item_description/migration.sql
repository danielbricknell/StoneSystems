-- Item description (synced with QuickBooks' Description), shown under the name
-- like Jobber's Pricebook. Additive and nullable: no existing data changes.
ALTER TABLE "inventory_items" ADD COLUMN "description" TEXT;
