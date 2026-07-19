import { Router } from "express";

import {
  currentUserController,
  loginController,
  registerController,
} from "../controller/auth";
import { createLoginRateLimiters } from "../middleware/rate-limit";
import { requireUser } from "../middleware/user-auth";

export const authRouter = Router();

authRouter.post("/auth/register", registerController);
const [loginEmailLimiter, loginIpLimiter] = createLoginRateLimiters();
authRouter.post(
  "/auth/login",
  loginEmailLimiter,
  loginIpLimiter,
  loginController,
);
authRouter.get("/auth/me", requireUser, currentUserController);
