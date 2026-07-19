import { createHash } from "node:crypto";
import { ipKeyGenerator, rateLimit, type Options } from "express-rate-limit";

import { createRedisRateLimitStore } from "../application/redis";

export type RateLimiterOptions = Partial<Options> & { scope?: string };

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function createRateLimiter(options: RateLimiterOptions = {}) {
  const { scope = "global", ...rateLimitOptions } = options;
  return rateLimit({
    windowMs:
      rateLimitOptions.windowMs ??
      positiveInteger(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
    limit:
      rateLimitOptions.limit ??
      positiveInteger(process.env.RATE_LIMIT_MAX, 1_000),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    store: rateLimitOptions.store ?? createRedisRateLimitStore(scope),
    handler: (_req, res) => {
      res.status(429).json({
        status: "error",
        message: "Too many requests",
      });
    },
    ...rateLimitOptions,
  });
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function loginLimitHandler(
  _req: Parameters<NonNullable<Options["handler"]>>[0],
  res: Parameters<NonNullable<Options["handler"]>>[1],
) {
  res.status(429).json({
    status: "error",
    message: "Too many requests",
  });
}

function canonicalEmailKey(
  req: Parameters<NonNullable<Options["keyGenerator"]>>[0],
) {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  if (!email) {
    return `invalid-email:${ipKeyGenerator(req.ip ?? "")}`;
  }
  return `email:${createHash("sha256").update(email).digest("base64url")}`;
}

function ipKey(req: Parameters<NonNullable<Options["keyGenerator"]>>[0]) {
  return `ip:${ipKeyGenerator(req.ip ?? "")}`;
}

export function createLoginRateLimiters(
  options: {
    email?: Partial<Options>;
    ip?: Partial<Options>;
    scope?: string;
  } = {},
) {
  const scope = options.scope ?? "login";
  const emailOptions = options.email ?? {};
  const ipOptions = options.ip ?? {};
  const emailLimiter = rateLimit({
    ...emailOptions,
    windowMs: emailOptions.windowMs ?? LOGIN_WINDOW_MS,
    limit: emailOptions.limit ?? 10,
    keyGenerator: canonicalEmailKey,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    store: emailOptions.store ?? createRedisRateLimitStore(`${scope}-email`),
    handler: loginLimitHandler,
  });
  const ipLimiter = rateLimit({
    ...ipOptions,
    windowMs: ipOptions.windowMs ?? LOGIN_WINDOW_MS,
    limit: ipOptions.limit ?? 50,
    keyGenerator: ipKey,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    store: ipOptions.store ?? createRedisRateLimitStore(`${scope}-ip`),
    handler: loginLimitHandler,
  });
  return [emailLimiter, ipLimiter] as const;
}

export function createRegistrationRateLimiter(
  options: RateLimiterOptions = {},
) {
  const { scope = "registration", ...rateLimitOptions } = options;
  return rateLimit({
    ...rateLimitOptions,
    windowMs:
      rateLimitOptions.windowMs ??
      positiveInteger(
        process.env.REGISTER_RATE_LIMIT_WINDOW_MS,
        60 * 60 * 1000,
      ),
    limit:
      rateLimitOptions.limit ??
      positiveInteger(process.env.REGISTER_RATE_LIMIT_MAX, 15),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    store: rateLimitOptions.store ?? createRedisRateLimitStore(scope),
    keyGenerator: ipKey,
    skipSuccessfulRequests: false,
    handler: loginLimitHandler,
  });
}
