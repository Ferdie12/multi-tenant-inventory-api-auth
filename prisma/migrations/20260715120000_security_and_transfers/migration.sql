-- Tenant API keys are stored as hashes, never as plaintext credentials.
ALTER TABLE "Tenant" ADD COLUMN "apiKeyHash" TEXT;

UPDATE "Tenant"
SET "apiKeyHash" = md5(random()::text || clock_timestamp()::text || id::text)
WHERE "apiKeyHash" IS NULL;

ALTER TABLE "Tenant" ALTER COLUMN "apiKeyHash" SET NOT NULL;
CREATE UNIQUE INDEX "Tenant_apiKeyHash_key" ON "Tenant"("apiKeyHash");

-- User authentication and tenant membership authorization.
CREATE TYPE "TenantRole" AS ENUM ('OWNER', 'ADMIN', 'STAFF');

CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TenantMembership" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "TenantRole" NOT NULL DEFAULT 'STAFF',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantMembership_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "TenantMembership_userId_idx" ON "TenantMembership"("userId");
CREATE UNIQUE INDEX "TenantMembership_tenantId_userId_key" ON "TenantMembership"("tenantId", "userId");

ALTER TABLE "TenantMembership"
  ADD CONSTRAINT "TenantMembership_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TenantMembership"
  ADD CONSTRAINT "TenantMembership_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Inventory mutations retain the authenticated actor when available.
ALTER TABLE "InventoryAdjustment" ADD COLUMN "performedByUserId" UUID;
ALTER TABLE "InventoryAdjustment"
  ADD CONSTRAINT "InventoryAdjustment_performedByUserId_fkey"
  FOREIGN KEY ("performedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "StockTransfer" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "sourceWarehouseId" UUID NOT NULL,
    "targetWarehouseId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT,
    "performedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StockTransfer_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "StockTransfer_different_warehouses" CHECK ("sourceWarehouseId" <> "targetWarehouseId")
);

CREATE INDEX "StockTransfer_tenantId_variantId_createdAt_idx"
  ON "StockTransfer"("tenantId", "variantId", "createdAt");

ALTER TABLE "StockTransfer"
  ADD CONSTRAINT "StockTransfer_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransfer"
  ADD CONSTRAINT "StockTransfer_variantId_tenantId_fkey"
  FOREIGN KEY ("variantId", "tenantId") REFERENCES "ProductVariant"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransfer"
  ADD CONSTRAINT "StockTransfer_sourceWarehouseId_tenantId_fkey"
  FOREIGN KEY ("sourceWarehouseId", "tenantId") REFERENCES "Warehouse"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransfer"
  ADD CONSTRAINT "StockTransfer_targetWarehouseId_tenantId_fkey"
  FOREIGN KEY ("targetWarehouseId", "tenantId") REFERENCES "Warehouse"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransfer"
  ADD CONSTRAINT "StockTransfer_performedByUserId_fkey"
  FOREIGN KEY ("performedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
