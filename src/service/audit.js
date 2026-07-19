export function writeAudit(tx, event) {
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
