import type { TenantRole } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      tenantId: string;
      userId: string;
      membershipRole: TenantRole;
      auth: {
        user: { id: string; name: string; email: string };
        tenant: { id: string; name: string; createdAt: Date };
        membership: { id: string; role: TenantRole };
      };
    }
  }
}

export {};
