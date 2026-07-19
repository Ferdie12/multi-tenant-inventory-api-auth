ALTER TABLE "Product" ADD COLUMN "archivedAt" TIMESTAMP(3), ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ProductVariant" ADD COLUMN "archivedAt" TIMESTAMP(3), ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Warehouse" ADD COLUMN "archivedAt" TIMESTAMP(3), ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "InventoryAdjustment" ADD COLUMN "idempotencyKey" TEXT;
ALTER TABLE "StockTransfer" ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "InventoryAdjustment_tenantId_idempotencyKey_key"
  ON "InventoryAdjustment"("tenantId", "idempotencyKey");
CREATE UNIQUE INDEX "StockTransfer_tenantId_idempotencyKey_key"
  ON "StockTransfer"("tenantId", "idempotencyKey");
