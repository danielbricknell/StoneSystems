-- Employee Hub: tools, and who has signed out the company ones. Only adds tables, one
-- empty column on offices and vehicles, and a new permission for managers.
-- AlterTable
ALTER TABLE "depots" ADD COLUMN     "tool_prefix" TEXT;

-- CreateTable
CREATE TABLE "tools" (
    "id" UUID NOT NULL,
    "depot_id" UUID NOT NULL,
    "company" BOOLEAN NOT NULL DEFAULT false,
    "number" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "holder_id" UUID,
    "held_since" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tool_moves" (
    "id" UUID NOT NULL,
    "tool_id" UUID NOT NULL,
    "holder_id" UUID,
    "moved_by" UUID NOT NULL,
    "moved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tool_moves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tools_depot_id_idx" ON "tools"("depot_id");

-- CreateIndex
CREATE INDEX "tools_holder_id_idx" ON "tools"("holder_id");

-- CreateIndex
CREATE INDEX "tool_moves_tool_id_moved_at_idx" ON "tool_moves"("tool_id", "moved_at");

-- AddForeignKey
ALTER TABLE "tools" ADD CONSTRAINT "tools_depot_id_fkey" FOREIGN KEY ("depot_id") REFERENCES "depots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tools" ADD CONSTRAINT "tools_holder_id_fkey" FOREIGN KEY ("holder_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_moves" ADD CONSTRAINT "tool_moves_tool_id_fkey" FOREIGN KEY ("tool_id") REFERENCES "tools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_moves" ADD CONSTRAINT "tool_moves_holder_id_fkey" FOREIGN KEY ("holder_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_moves" ADD CONSTRAINT "tool_moves_moved_by_fkey" FOREIGN KEY ("moved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A number is used once among a truck's tools, and once among all company tools. Removed tools don't count.
CREATE UNIQUE INDEX "tools_truck_number_key" ON "tools"("depot_id", lower("number")) WHERE "active" AND NOT "company";
CREATE UNIQUE INDEX "tools_company_number_key" ON "tools"(lower("number")) WHERE "active" AND "company";

-- "Manage everyone's Employee Hub" is part of the Manager preset now, so people who are exactly Manager get it.
-- Anyone with custom permissions doesn't.
UPDATE "users" SET "permissions" = "permissions" || '{"hub":true}'::jsonb
WHERE "permissions" = '{"files":true,"pricing":true,"jobCosting":true,"payments":true,"reports":true,"products":false,"stock":false,"paymentsPage":false,"schedule":"edit_all","time":"all","notes":"delete","expenses":"all","customers":"delete","requests":"delete","quotes":"delete","jobs":"delete","invoices":"delete","offices":"edit","menu":["customers","requests","quotes","jobs","invoices"]}'::jsonb;
