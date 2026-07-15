import Joi from "joi";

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
