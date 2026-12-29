-- Vendors: who the business buys from, the parts they sell and their prices.
-- Only adds tables and one empty column; nothing existing is changed.
-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "vendor_id" UUID;

-- CreateTable
CREATE TABLE "vendors" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "address" TEXT,
    "account_number" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_contacts" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_vendors" (
    "id" UUID NOT NULL,
    "inventory_item_id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "part_vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_prices" (
    "id" UUID NOT NULL,
    "part_vendor_id" UUID NOT NULL,
    "price" DECIMAL(12,2),
    "set_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "set_by" UUID NOT NULL,

    CONSTRAINT "vendor_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vendor_contacts_vendor_id_idx" ON "vendor_contacts"("vendor_id");

-- CreateIndex
CREATE INDEX "part_vendors_vendor_id_idx" ON "part_vendors"("vendor_id");

-- CreateIndex
CREATE UNIQUE INDEX "part_vendors_inventory_item_id_vendor_id_key" ON "part_vendors"("inventory_item_id", "vendor_id");

-- CreateIndex
CREATE INDEX "vendor_prices_part_vendor_id_set_at_idx" ON "vendor_prices"("part_vendor_id", "set_at");

-- CreateIndex
CREATE INDEX "expenses_vendor_id_idx" ON "expenses"("vendor_id");

-- AddForeignKey
ALTER TABLE "vendor_contacts" ADD CONSTRAINT "vendor_contacts_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_vendors" ADD CONSTRAINT "part_vendors_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_vendors" ADD CONSTRAINT "part_vendors_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_prices" ADD CONSTRAINT "vendor_prices_part_vendor_id_fkey" FOREIGN KEY ("part_vendor_id") REFERENCES "part_vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_prices" ADD CONSTRAINT "vendor_prices_set_by_fkey" FOREIGN KEY ("set_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- At most one default vendor per part.
CREATE UNIQUE INDEX "part_vendors_one_default" ON "part_vendors"("inventory_item_id") WHERE "is_default";
