import Joi from "joi";

export type RegisterInput = { tenantName: string; name: string; email: string; password: string };
export type LoginInput = { email: string; password: string };

const email = Joi.string().trim().lowercase().email().max(254).required();
const password = Joi.string().min(12).max(128).required();

export const registerInput = Joi.object({
  tenantName: Joi.string().trim().min(1).max(120).required(),
  name: Joi.string().trim().min(1).max(120).required(),
  email,
  password
});

export const loginInput = Joi.object({
  email,
  password
});
