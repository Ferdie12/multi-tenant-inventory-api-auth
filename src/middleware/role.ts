import { HttpError } from "../error/response-error.js";
import type { NextFunction, Request, Response } from "express";
import type { TenantRole } from "@prisma/client";

/**
 * Require an already-authenticated membership to have one of the listed roles.
 * Tenant context is still derived exclusively by requireTenant first.
 */
export function requireRole(...allowedRoles: TenantRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!allowedRoles.includes(req.membershipRole)) {
      return next(new HttpError(403, "Insufficient tenant role"));
    }
    return next();
  };
}

export const requireOwner = requireRole("OWNER");
export const requireCatalogManager = requireRole("OWNER", "ADMIN");
