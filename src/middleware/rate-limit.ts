import { createHash } from "node:crypto";
import { ipKeyGenerator, rateLimit, type Options } from "express-rate-limit";

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function createRateLimiter(options: Partial<Options> = {}) {
  return rateLimit({
    windowMs:
      options.windowMs ??
      positiveInteger(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
    limit: options.limit ?? positiveInteger(process.env.RATE_LIMIT_MAX, 1_000),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        status: "error",
        message: "Too many requests",
      });
    },
    ...options,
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
  } = {},
) {
  const emailLimiter = rateLimit({
    ...options.email,
    windowMs: options.email?.windowMs ?? LOGIN_WINDOW_MS,
    limit: options.email?.limit ?? 10,
    keyGenerator: canonicalEmailKey,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: loginLimitHandler,
  });
  const ipLimiter = rateLimit({
    ...options.ip,
    windowMs: options.ip?.windowMs ?? LOGIN_WINDOW_MS,
    limit: options.ip?.limit ?? 50,
    keyGenerator: ipKey,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: loginLimitHandler,
  });
  return [emailLimiter, ipLimiter] as const;
}
