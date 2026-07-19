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

export async function listMembersController(req, res) {
  const pagination = validate(memberQuery, req.query);
  const result = await listMembers(req.tenantId, pagination);
  return sendSuccess(res, {
    message: "Members retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function createMemberController(req, res) {
  const input = validate(createMemberInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "Member created successfully",
    data: await createMember(req.tenantId, input, req.userId),
  });
}

export async function updateMemberController(req, res) {
  const { membershipId } = validate(memberParams, req.params);
  const input = validate(updateMemberInput, req.body);
  return sendSuccess(res, {
    message: "Member updated successfully",
    data: await updateMember(req.tenantId, membershipId, input, req.userId),
  });
}

export async function removeMemberController(req, res) {
  const { membershipId } = validate(memberParams, req.params);
  await removeMember(
    req.tenantId,
    membershipId,
    req.auth.membership.id,
    req.userId,
  );
  return res.status(204).send();
}
