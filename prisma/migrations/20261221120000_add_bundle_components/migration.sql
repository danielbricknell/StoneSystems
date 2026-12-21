-- Bundles: QuickBooks "Group" items and the items they're made of.
-- Only adds a new table; nothing existing is changed.
CREATE TABLE "bundle_components" (
    "id" UUID NOT NULL,
    "bundle_id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "bundle_components_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "bundle_components_bundle_id_position_key" ON "bundle_components"("bundle_id", "position");
CREATE INDEX "bundle_components_component_id_idx" ON "bundle_components"("component_id");

ALTER TABLE "bundle_components" ADD CONSTRAINT "bundle_components_bundle_id_fkey" FOREIGN KEY ("bundle_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bundle_components" ADD CONSTRAINT "bundle_components_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
