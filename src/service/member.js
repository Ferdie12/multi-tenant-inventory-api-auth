import { prisma } from "../application/database.js";
import { HttpError } from "../error/response-error.js";
import { hashPassword } from "../security/password.js";
import { buildPagination } from "../validation/common.js";

function memberView(membership) {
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

export async function listMembers(tenantId, { page, limit }) {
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

export async function createMember(tenantId, input) {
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
      return membership;
    });
    return memberView(result);
  } catch (error) {
    if (error.code === "P2002")
      throw new HttpError(409, "Email is already registered");
    throw error;
  }
}

export async function updateMember(tenantId, membershipId, input) {
  const membership = await prisma.tenantMembership.findFirst({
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
  const updated = await prisma.tenantMembership.update({
    where: { id: membershipId },
    data: { role: input.role },
    include: includeUser,
  });
  return memberView(updated);
}

export async function removeMember(
  tenantId,
  membershipId,
  currentMembershipId,
) {
  const membership = await prisma.tenantMembership.findFirst({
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
  await prisma.tenantMembership.delete({ where: { id: membershipId } });
}
