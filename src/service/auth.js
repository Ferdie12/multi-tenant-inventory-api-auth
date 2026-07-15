import { prisma } from "../application/database.js";
import { HttpError } from "../error/response-error.js";
import { createApiKey } from "../security/api-key.js";
import { createAccessToken } from "../security/access-token.js";
import { hashPassword, verifyPassword } from "../security/password.js";

function authResponse(user, membership) {
  return {
    user: { id: user.id, name: user.name, email: user.email },
    tenant: membership.tenant,
    membership: { id: membership.id, role: membership.role },
    accessToken: createAccessToken({
      userId: user.id,
      membershipId: membership.id,
      tenantId: membership.tenantId,
      role: membership.role
    }),
    tokenType: "Bearer",
    expiresIn: Number(process.env.AUTH_TOKEN_TTL_SECONDS ?? 3600)
  };
}

export async function register(input) {
  const passwordHash = await hashPassword(input.password);
  const apiKey = createApiKey();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.name, email: input.email, passwordHash }
      });
      const tenant = await tx.tenant.create({
        data: { name: input.tenantName, apiKeyHash: apiKey.hash }
      });
      const membership = await tx.tenantMembership.create({
        data: { userId: user.id, tenantId: tenant.id, role: "OWNER" },
        include: {
          tenant: { select: { id: true, name: true, createdAt: true } }
        }
      });
      return { user, membership };
    });
    return authResponse(result.user, result.membership);
  } catch (error) {
    if (error.code === "P2002") {
      throw new HttpError(409, "Email is already registered");
    }
    throw error;
  }
}

export async function login(input) {
  const user = await prisma.user.findUnique({
    where: { email: input.email }
  });
  if (!user) {
    await hashPassword(input.password);
    throw new HttpError(401, "Invalid email or password");
  }

  const passwordMatches = await verifyPassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw new HttpError(401, "Invalid email or password");
  }

  const membership = await prisma.tenantMembership.findFirst({
    where: { userId: user.id },
    include: {
      tenant: { select: { id: true, name: true, createdAt: true } }
    }
  });
  if (!membership) {
    throw new HttpError(401, "Invalid email or password");
  }

  return authResponse(user, membership);
}
