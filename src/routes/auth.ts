import { Router } from "express";

import {
  currentUserController,
  loginController,
  registerController,
} from "../controller/auth";
import {
  createLoginRateLimiters,
  createRegistrationRateLimiter,
  type RateLimiterOptions,
} from "../middleware/rate-limit";
import type { Options } from "express-rate-limit";
import { requireUser } from "../middleware/user-auth";

export type AuthRouterOptions = {
  registration?: RateLimiterOptions;
  login?: {
    email?: Partial<Options>;
    ip?: Partial<Options>;
    scope?: string;
  };
};

export function createAuthRouter(options: AuthRouterOptions = {}) {
  const router = Router();
  const [loginEmailLimiter, loginIpLimiter] = createLoginRateLimiters(
    options.login,
  );

  router.post(
    "/auth/register",
    createRegistrationRateLimiter(options.registration),
    registerController,
  );
  router.post(
    "/auth/login",
    loginEmailLimiter,
    loginIpLimiter,
    loginController,
  );
  router.get("/auth/me", requireUser, currentUserController);
  return router;
}
