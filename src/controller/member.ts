import { sendSuccess } from "../response/api-response.js";
import { validate } from "../validation/common.js";
import {
  createMemberInput,
  memberParams,
  memberQuery,
  updateMemberInput,
} from "../validation/member.js";
import {
  createMember,
  listMembers,
  removeMember,
  updateMember,
} from "../service/member.js";
import type { CreateMemberInput, MemberParams, MemberQuery, UpdateMemberInput } from "../validation/member.js";
import type { Request, Response } from "express";

export async function listMembersController(req: Request, res: Response) {
  const pagination = validate<MemberQuery>(memberQuery, req.query);
  const result = await listMembers(req.tenantId, pagination);
  return sendSuccess(res, {
    message: "Members retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function createMemberController(req: Request, res: Response) {
  const input = validate<CreateMemberInput>(createMemberInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "Member created successfully",
    data: await createMember(req.tenantId, input, req.userId),
  });
}

export async function updateMemberController(req: Request, res: Response) {
  const { membershipId } = validate<MemberParams>(memberParams, req.params);
  const input = validate<UpdateMemberInput>(updateMemberInput, req.body);
  return sendSuccess(res, {
    message: "Member updated successfully",
    data: await updateMember(req.tenantId, membershipId, input, req.userId),
  });
}

export async function removeMemberController(req: Request, res: Response) {
  const { membershipId } = validate<MemberParams>(memberParams, req.params);
  await removeMember(
    req.tenantId,
    membershipId,
    req.auth.membership.id,
    req.userId,
  );
  return res.status(204).send();
}
