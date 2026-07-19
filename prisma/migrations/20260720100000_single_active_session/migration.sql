ALTER TABLE "TenantMembership"
  ADD COLUMN "sessionGeneration" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "TenantMembership"
  ADD CONSTRAINT "TenantMembership_sessionGeneration_positive_check"
  CHECK ("sessionGeneration" >= 1);
