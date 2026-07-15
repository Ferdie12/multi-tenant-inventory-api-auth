import { sendSuccess } from "../response/api-response.js";
import { login, register } from "../service/auth.js";
import { validate } from "../validation/common.js";
import { loginInput, registerInput } from "../validation/auth.js";

export async function registerController(req, res) {
  const input = validate(registerInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "User and tenant registered successfully",
    data: await register(input)
  });
}

export async function loginController(req, res) {
  const input = validate(loginInput, req.body);
  return sendSuccess(res, {
    message: "Login successful",
    data: await login(input)
  });
}

export function currentUserController(req, res) {
  return sendSuccess(res, {
    message: "Authenticated user retrieved successfully",
    data: req.auth
  });
}
