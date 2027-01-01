-- Employee Hub: what trucks carry, and what the team asks for. Only adds tables and one empty column on users.
-- CreateEnum
CREATE TYPE "NeedStatus" AS ENUM ('requested', 'ordered', 'ready', 'done', 'declined');

-- CreateEnum
CREATE TYPE "NeedUrgency" AS ENUM ('whenever', 'week', 'urgent');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "needs_seen_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "truck_supplies" (
    "id" UUID NOT NULL,
    "depot_id" UUID NOT NULL,
    "item_id" UUID,
    "name" TEXT NOT NULL,
    "unit" TEXT,
    "count" INTEGER NOT NULL DEFAULT 0,
    "alert_below" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "truck_supplies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "needs" (
    "id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "what" TEXT NOT NULL,
    "type" TEXT,
    "quantity" INTEGER,
    "urgency" "NeedUrgency" NOT NULL DEFAULT 'whenever',
    "notes" TEXT,
    "restock" BOOLEAN NOT NULL DEFAULT false,
    "depot_id" UUID,
    "supply_id" UUID,
    "status" "NeedStatus" NOT NULL DEFAULT 'requested',
    "status_by" UUID,
    "status_at" TIMESTAMP(3),
    "reply" TEXT,
    "replied_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "needs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "truck_supplies_item_id_idx" ON "truck_supplies"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "truck_supplies_depot_id_item_id_key" ON "truck_supplies"("depot_id", "item_id");

-- CreateIndex
CREATE INDEX "needs_requested_by_idx" ON "needs"("requested_by");

-- CreateIndex
CREATE INDEX "needs_status_idx" ON "needs"("status");

-- CreateIndex
CREATE INDEX "needs_supply_id_idx" ON "needs"("supply_id");

-- AddForeignKey
ALTER TABLE "truck_supplies" ADD CONSTRAINT "truck_supplies_depot_id_fkey" FOREIGN KEY ("depot_id") REFERENCES "depots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "truck_supplies" ADD CONSTRAINT "truck_supplies_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "needs" ADD CONSTRAINT "needs_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "needs" ADD CONSTRAINT "needs_status_by_fkey" FOREIGN KEY ("status_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "needs" ADD CONSTRAINT "needs_replied_by_fkey" FOREIGN KEY ("replied_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "needs" ADD CONSTRAINT "needs_depot_id_fkey" FOREIGN KEY ("depot_id") REFERENCES "depots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "needs" ADD CONSTRAINT "needs_supply_id_fkey" FOREIGN KEY ("supply_id") REFERENCES "truck_supplies"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A supply is asked for once at a time.
CREATE UNIQUE INDEX "needs_open_restock_key" ON "needs"("supply_id") WHERE "status" IN ('requested', 'ordered', 'ready');
