import { sendSuccess } from "../response/api-response";
import { login, register } from "../service/auth";
import { validate } from "../validation/common";
import { loginInput, registerInput } from "../validation/auth";
import type { Request, Response } from "express";
import type { LoginInput, RegisterInput } from "../validation/auth";

export async function registerController(req: Request, res: Response) {
  const input = validate<RegisterInput>(registerInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "User and tenant registered successfully",
    data: await register(input)
  });
}

export async function loginController(req: Request, res: Response) {
  const input = validate<LoginInput>(loginInput, req.body);
  return sendSuccess(res, {
    message: "Login successful",
    data: await login(input)
  });
}

export function currentUserController(req: Request, res: Response) {
  return sendSuccess(res, {
    message: "Authenticated user retrieved successfully",
    data: req.auth
  });
}
