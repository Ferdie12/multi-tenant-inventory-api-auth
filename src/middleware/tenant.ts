import {
  applyMembershipContext,
  resolveBearerMembership
} from "./user-auth.js";
import type { NextFunction, Request, Response } from "express";

export async function requireTenant(req: Request, _res: Response, next: NextFunction) {
  const membership = await resolveBearerMembership(req);
  applyMembershipContext(req, membership);
  next();
}
