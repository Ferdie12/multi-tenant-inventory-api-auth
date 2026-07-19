import type { Prisma } from "@prisma/client";

type AuditEventInput = {
  tenantId: string;
  actorUserId?: string;
  action: string;
  resourceType: string;
  resourceId: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

export function writeAudit(
  tx: Prisma.TransactionClient,
  event: AuditEventInput,
) {
  return tx.auditEvent.create({
    data: {
      tenantId: event.tenantId,
      actorUserId: event.actorUserId ?? null,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      before: event.before ?? undefined,
      after: event.after ?? undefined,
    },
  });
}
