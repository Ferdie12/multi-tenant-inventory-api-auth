import { Router } from "express";
import { requireCatalogManager, requireOwner } from "../middleware/role.js";
import { requireTenant } from "../middleware/tenant.js";
import {
  createMemberController,
  listMembersController,
  removeMemberController,
  updateMemberController,
} from "../controller/member.js";

export const memberRouter = Router();

memberRouter.get(
  "/members",
  requireTenant,
  requireCatalogManager,
  listMembersController,
);
memberRouter.post(
  "/members",
  requireTenant,
  requireOwner,
  createMemberController,
);
memberRouter.patch(
  "/members/:membershipId",
  requireTenant,
  requireOwner,
  updateMemberController,
);
memberRouter.delete(
  "/members/:membershipId",
  requireTenant,
  requireOwner,
  removeMemberController,
);
