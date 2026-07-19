import Joi from "joi";

import { emailInput, loginPasswordInput, newPasswordInput } from "./identity";

export type RegisterInput = {
  tenantName: string;
  name: string;
  email: string;
  password: string;
};
export type LoginInput = { email: string; password: string };

export const registerInput = Joi.object({
  tenantName: Joi.string().trim().min(1).max(120).required(),
  name: Joi.string().trim().min(1).max(120).required(),
  email: emailInput,
  password: newPasswordInput,
});

export const loginInput = Joi.object({
  email: emailInput,
  password: loginPasswordInput,
});
