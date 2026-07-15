-- A user account owns at most one tenant in this onboarding model.
DROP INDEX "TenantMembership_userId_idx";
DROP INDEX "TenantMembership_tenantId_userId_key";
CREATE UNIQUE INDEX "TenantMembership_userId_key" ON "TenantMembership"("userId");
