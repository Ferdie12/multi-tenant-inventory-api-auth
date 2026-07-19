import { prisma } from "../application/database.js";
import { HttpError } from "../error/response-error.js";
import { hashPassword } from "../security/password.js";
import { buildPagination } from "../validation/common.js";
import { serializableTransaction } from "../application/transaction.js";
import { writeAudit } from "./audit.js";
import type { TenantRole } from "@prisma/client";
import type {
  CreateMemberInput,
  MemberQuery,
  UpdateMemberInput,
} from "../validation/member.js";

type MemberRecord = {
  id: string;
  role: TenantRole;
  createdAt: Date;
  user: { id: string; name: string; email: string };
};

function memberView(membership: MemberRecord) {
  return {
    id: membership.id,
    role: membership.role,
    createdAt: membership.createdAt,
    user: {
      id: membership.user.id,
      name: membership.user.name,
      email: membership.user.email,
    },
  };
}

const includeUser = { user: { select: { id: true, name: true, email: true } } };

export async function listMembers(tenantId: string, { page, limit }: MemberQuery) {
  const where = { tenantId };
  const [items, total] = await prisma.$transaction([
    prisma.tenantMembership.findMany({
      where,
      include: includeUser,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.tenantMembership.count({ where }),
  ]);
  return {
    items: items.map(memberView),
    pagination: buildPagination(page, limit, total),
  };
}

export async function createMember(
  tenantId: string,
  input: CreateMemberInput,
  actorUserId: string,
) {
  const passwordHash = await hashPassword(input.password);
  try {
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.name, email: input.email, passwordHash },
      });
      const membership = await tx.tenantMembership.create({
        data: { tenantId, userId: user.id, role: "ADMIN" },
        include: includeUser,
      });
      await writeAudit(tx, {
        tenantId,
        actorUserId,
        action: "CREATE",
        resourceType: "TenantMembership",
        resourceId: membership.id,
        after: { userId: user.id, role: membership.role },
      });
      return membership;
    });
    return memberView(result);
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002")
      throw new HttpError(409, "Email is already registered");
    throw error;
  }
}

export async function updateMember(
  tenantId: string,
  membershipId: string,
  input: UpdateMemberInput,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    const membership = await tx.tenantMembership.findFirst({
      where: { id: membershipId, tenantId },
      include: includeUser,
    });
    if (!membership) throw new HttpError(404, "Membership not found");
    if (membership.role === "OWNER")
      throw new HttpError(
        409,
        "Owner membership cannot be demoted",
        undefined,
        "OWNER_INVARIANT",
      );
    await tx.tenantMembership.updateMany({
      where: { id: membershipId, tenantId },
      data: { role: input.role },
    });
    const updated = await tx.tenantMembership.findFirst({
      where: { id: membershipId, tenantId },
      include: includeUser,
    });
    if (!updated) throw new HttpError(404, "Membership not found");
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "UPDATE",
      resourceType: "TenantMembership",
      resourceId: membershipId,
      before: { role: membership.role },
      after: { role: updated.role },
    });
    return memberView(updated);
  });
}

export async function removeMember(
  tenantId: string,
  membershipId: string,
  currentMembershipId: string,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    const membership = await tx.tenantMembership.findFirst({
      where: { id: membershipId, tenantId },
    });
    if (!membership) throw new HttpError(404, "Membership not found");
    if (membership.id === currentMembershipId || membership.role === "OWNER")
      throw new HttpError(
        409,
        "Owner membership cannot be removed",
        undefined,
        "OWNER_INVARIANT",
      );
    await tx.tenantMembership.deleteMany({
      where: { id: membershipId, tenantId },
    });
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "REMOVE",
      resourceType: "TenantMembership",
      resourceId: membershipId,
      before: { userId: membership.userId, role: membership.role },
      after: { removed: true },
    });
  });
}
