-- AlterTable: QuickBooks item-sync columns. Additive only; existing rows keep
-- their data and default to active.
ALTER TABLE "inventory_items" ADD COLUMN "qbo_realm_id" TEXT,
ADD COLUMN "qbo_item_type" TEXT,
ADD COLUMN "qbo_synced_at" TIMESTAMP(3),
ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_user_id" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_qbo_realm_id_qbo_item_id_key" ON "inventory_items"("qbo_realm_id", "qbo_item_id");
