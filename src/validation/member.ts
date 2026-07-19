import Joi from "joi";

import { emailInput, newPasswordInput } from "./identity";

export type MemberParams = { membershipId: string };
export type MemberQuery = { page: number; limit: number };
export type CreateMemberInput = {
  name: string;
  email: string;
  password: string;
  role: "ADMIN";
};
export type UpdateMemberInput = { role: "ADMIN" };

export const memberParams = Joi.object({
  membershipId: Joi.string().guid({ version: "uuidv4" }).required(),
});

export const memberQuery = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(50),
});

export const createMemberInput = Joi.object({
  name: Joi.string().trim().min(1).max(160).required(),
  email: emailInput,
  password: newPasswordInput,
  role: Joi.string().valid("ADMIN").required(),
});

export const updateMemberInput = Joi.object({
  role: Joi.string().valid("ADMIN").required(),
});
