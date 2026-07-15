import {
  applyMembershipContext,
  resolveBearerMembership
} from "./user-auth.js";

export async function requireTenant(req, _res, next) {
  const membership = await resolveBearerMembership(req);
  applyMembershipContext(req, membership);
  next();
}
