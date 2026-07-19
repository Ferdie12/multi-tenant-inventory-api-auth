import { prisma } from "../application/database";
import { HttpError } from "../error/response-error";
import { createApiKey } from "../security/api-key";
import { createAccessToken } from "../security/access-token";
import {
  hashPassword,
  verifyPassword,
  verifyUnknownPassword,
} from "../security/password";
import type { TenantRole } from "@prisma/client";
import type { LoginInput, RegisterInput } from "../validation/auth";

type AuthUser = { id: string; name: string; email: string };
type AuthMembership = {
  id: string;
  userId: string;
  tenantId: string;
  role: TenantRole;
  sessionGeneration: number;
  tenant: { id: string; name: string; createdAt: Date };
};

function authResponse(user: AuthUser, membership: AuthMembership) {
  return {
    user: { id: user.id, name: user.name, email: user.email },
    tenant: membership.tenant,
    membership: { id: membership.id, role: membership.role },
    accessToken: createAccessToken({
      userId: user.id,
      membershipId: membership.id,
      tenantId: membership.tenantId,
      role: membership.role,
      sessionGeneration: membership.sessionGeneration,
    }),
    tokenType: "Bearer",
    expiresIn: Number(process.env.AUTH_TOKEN_TTL_SECONDS ?? 3600),
  };
}

export async function register(input: RegisterInput) {
  const passwordHash = await hashPassword(input.password);
  const apiKey = createApiKey();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.name, email: input.email, passwordHash },
      });
      const tenant = await tx.tenant.create({
        data: { name: input.tenantName, apiKeyHash: apiKey.hash },
      });
      const membership = await tx.tenantMembership.create({
        data: { userId: user.id, tenantId: tenant.id, role: "OWNER" },
        select: {
          id: true,
          userId: true,
          tenantId: true,
          role: true,
          sessionGeneration: true,
          tenant: { select: { id: true, name: true, createdAt: true } },
        },
      });
      return { user, membership };
    });
    return authResponse(result.user, result.membership);
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new HttpError(409, "Email is already registered");
    }
    throw error;
  }
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: {
      membership: { select: { id: true, tenantId: true } },
    },
  });
  if (!user) {
    await verifyUnknownPassword(input.password);
    throw new HttpError(401, "Invalid email or password");
  }

  const passwordVerification = await verifyPassword(
    input.password,
    user.passwordHash,
  );
  if (!passwordVerification.matches) {
    throw new HttpError(401, "Invalid email or password");
  }
  const loginMembership = user.membership;
  if (!loginMembership) {
    throw new HttpError(401, "Invalid email or password");
  }

  const nextPasswordHash = passwordVerification.needsRehash
    ? await hashPassword(input.password)
    : undefined;
  const membership = await prisma.$transaction(async (tx) => {
    const updated = await tx.tenantMembership.updateMany({
      where: {
        id: loginMembership.id,
        userId: user.id,
        tenantId: loginMembership.tenantId,
      },
      data: { sessionGeneration: { increment: 1 } },
    });
    if (updated.count !== 1) {
      throw new HttpError(401, "Invalid email or password");
    }
    if (nextPasswordHash) {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: nextPasswordHash },
      });
    }
    return tx.tenantMembership.findFirstOrThrow({
      where: {
        id: loginMembership.id,
        userId: user.id,
        tenantId: loginMembership.tenantId,
      },
      include: {
        tenant: { select: { id: true, name: true, createdAt: true } },
      },
    });
  });

  return authResponse(user, membership);
}
