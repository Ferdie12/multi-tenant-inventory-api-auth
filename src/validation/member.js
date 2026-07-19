import Joi from "joi";

export const memberParams = Joi.object({
  membershipId: Joi.string().guid({ version: "uuidv4" }).required(),
});

export const memberQuery = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(50),
});

export const createMemberInput = Joi.object({
  name: Joi.string().trim().min(1).max(160).required(),
  email: Joi.string().trim().email().max(320).required(),
  password: Joi.string().min(12).max(200).required(),
  role: Joi.string().valid("ADMIN").required(),
});

export const updateMemberInput = Joi.object({
  role: Joi.string().valid("ADMIN").required(),
});
