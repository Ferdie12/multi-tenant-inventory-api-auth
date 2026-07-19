import { prisma } from "../application/database";
import { HttpError } from "../error/response-error";
import { verifyAccessToken } from "../security/access-token";
import type { NextFunction, Request, Response } from "express";

function bearerToken(req: Request): string {
  const authorization = req.get("authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError(401, "Bearer access token is required");
  return match[1];
}

export async function resolveBearerMembership(req: Request) {
  const payload = verifyAccessToken(bearerToken(req));
  if (!payload) throw new HttpError(401, "Invalid or expired access token");

  const membership = await prisma.tenantMembership.findFirst({
    where: {
      id: payload.membershipId,
      userId: payload.sub,
      tenantId: payload.tenantId
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
      tenant: { select: { id: true, name: true, createdAt: true } }
    }
  });
  if (!membership) throw new HttpError(401, "Access token membership is no longer active");
  if (payload.sessionGeneration !== membership.sessionGeneration) {
    throw new HttpError(
      401,
      "Access token was replaced by a newer login",
      undefined,
      "SESSION_REPLACED",
    );
  }
  return membership;
}

export function applyMembershipContext(
  req: Request,
  membership: Awaited<ReturnType<typeof resolveBearerMembership>>,
) {
  req.auth = {
    user: membership.user,
    tenant: membership.tenant,
    membership: { id: membership.id, role: membership.role }
  };
  req.userId = membership.userId;
  req.tenantId = membership.tenantId;
  req.membershipRole = membership.role;
}

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const membership = await resolveBearerMembership(req);
  applyMembershipContext(req, membership);
  next();
}
