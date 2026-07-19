UPDATE "TenantMembership" SET "role" = 'ADMIN' WHERE "role" = 'STAFF';

ALTER TABLE "TenantMembership" ALTER COLUMN "role" DROP DEFAULT;
ALTER TYPE "TenantRole" RENAME TO "TenantRole_old";
CREATE TYPE "TenantRole" AS ENUM ('OWNER', 'ADMIN');
ALTER TABLE "TenantMembership"
  ALTER COLUMN "role" TYPE "TenantRole"
  USING "role"::text::"TenantRole";
ALTER TABLE "TenantMembership" ALTER COLUMN "role" SET DEFAULT 'ADMIN';
DROP TYPE "TenantRole_old";
