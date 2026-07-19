import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";

import { createApp } from "../src/app";
import {
  closeRedis,
  createRedisRateLimitStore,
} from "../src/application/redis";
import { handleError } from "../src/error/response-error";
import {
  createLoginRateLimiters,
  createRateLimiter,
} from "../src/middleware/rate-limit";
import { createHealthRouter } from "../src/routes/health";
import { clearTestRateLimitKeys } from "./support/redis";

const app = createApp();

beforeEach(clearTestRateLimitKeys);

after(async () => {
  await clearTestRateLimitKeys();
  await closeRedis();
});

test("health endpoint remains a backward-compatible liveness check", async () => {
  const response = await request(app).get("/health").expect(200);
  assert.deepEqual(response.body, {
    status: "ok",
    message: "API is ready",
    data: { service: "multi-tenant-inventory" },
  });
});

test("liveness endpoints do not call dependency probes", async () => {
  let probeCalls = 0;
  const healthApp = createApp({
    healthRouter: createHealthRouter({
      dependencies: {
        postgres: async () => {
          probeCalls += 1;
        },
        redis: async () => {
          probeCalls += 1;
        },
      },
    }),
  });

  await request(healthApp).get("/health").expect(200);
  const response = await request(healthApp).get("/health/live").expect(200);

  assert.equal(probeCalls, 0);
  assert.deepEqual(response.body, {
    status: "ok",
    message: "API is live",
    data: { service: "multi-tenant-inventory" },
  });
});

test("readiness reports ready only after PostgreSQL and Redis respond", async () => {
  const calls: string[] = [];
  const healthApp = createApp({
    healthRouter: createHealthRouter({
      dependencies: {
        postgres: async () => {
          calls.push("postgres");
        },
        redis: async () => {
          calls.push("redis");
        },
      },
    }),
  });

  const response = await request(healthApp).get("/health/ready").expect(200);

  assert.deepEqual(calls.sort(), ["postgres", "redis"]);
  assert.deepEqual(response.body, {
    status: "ok",
    message: "API is ready",
    data: { service: "multi-tenant-inventory" },
  });
});

test("readiness returns a generic 503 when a dependency rejects", async () => {
  const healthApp = createApp({
    healthRouter: createHealthRouter({
      dependencies: {
        postgres: async () => {
          throw new Error("postgresql://credentials-must-not-leak");
        },
        redis: async () => undefined,
      },
    }),
  });

  const response = await request(healthApp).get("/health/ready").expect(503);

  assert.deepEqual(response.body, {
    status: "error",
    message: "Service unavailable",
  });
  assert.doesNotMatch(
    JSON.stringify(response.body),
    /credentials-must-not-leak/,
  );
});

test("readiness applies a deadline to every dependency probe", async () => {
  const neverResolves = new Promise<void>(() => undefined);
  const healthApp = createApp({
    healthRouter: createHealthRouter({
      dependencies: {
        postgres: async () => undefined,
        redis: () => neverResolves,
      },
      timeoutMs: 10,
    }),
  });

  const response = await request(healthApp).get("/health/ready").expect(503);

  assert.deepEqual(response.body, {
    status: "error",
    message: "Service unavailable",
  });
});

test("health routes bypass the Redis-backed global limiter", async () => {
  const store = createRedisRateLimitStore(
    "health-bypass-test",
    async (...args) => {
      if (args[0] === "SCRIPT") return "fake-script-sha";
      throw new Error("Redis unavailable");
    },
  );
  const healthApp = createApp({
    rateLimiter: createRateLimiter({ store, scope: "unused" }),
  });

  await request(healthApp).get("/health").expect(200);
  await request(healthApp).get("/health/live").expect(200);
  await request(healthApp).get("/does-not-exist").expect(503);
});

test("HTTP responses include security headers and hide the Express fingerprint", async () => {
  const response = await request(app).get("/health").expect(200);

  assert.equal(response.headers["x-powered-by"], undefined);
  assert.ok(response.headers["content-security-policy"]);
  assert.equal(response.headers["x-content-type-options"], "nosniff");
});

test("rate limiter returns a consistent 429 response after the configured limit", async () => {
  const limitedApp = express();
  limitedApp.use(
    createRateLimiter({ windowMs: 60_000, limit: 1, scope: "single-limit" }),
  );
  limitedApp.get("/limited", (_req, res) => res.json({ status: "ok" }));

  await request(limitedApp).get("/limited").expect(200);
  const response = await request(limitedApp).get("/limited").expect(429);

  assert.deepEqual(response.body, {
    status: "error",
    message: "Too many requests",
  });
  assert.ok(response.headers["ratelimit"]);
  assert.equal(response.headers["x-ratelimit-limit"], undefined);
});

test("rate limiter shares counters across application instances", async () => {
  const firstApp = express();
  firstApp.use(
    createRateLimiter({ windowMs: 60_000, limit: 1, scope: "shared-limit" }),
  );
  firstApp.get("/limited", (_req, res) => res.json({ status: "ok" }));

  const secondApp = express();
  secondApp.use(
    createRateLimiter({ windowMs: 60_000, limit: 1, scope: "shared-limit" }),
  );
  secondApp.get("/limited", (_req, res) => res.json({ status: "ok" }));

  await request(firstApp).get("/limited").expect(200);
  await request(secondApp).get("/limited").expect(429);
});

test("rate limiter fails closed when Redis is unavailable", async () => {
  const limitedApp = express();
  const store = createRedisRateLimitStore(
    "unavailable-test",
    async (...args) => {
      if (args[0] === "SCRIPT") return "fake-script-sha";
      throw new Error("redis://credentials-must-not-leak");
    },
  );
  let handlerCalled = false;

  limitedApp.use(
    createRateLimiter({ windowMs: 60_000, limit: 1, scope: "unused", store }),
  );
  limitedApp.get("/limited", (_req, res) => {
    handlerCalled = true;
    res.json({ status: "ok" });
  });
  limitedApp.use(handleError);

  const response = await request(limitedApp).get("/limited").expect(503);

  assert.equal(handlerCalled, false);
  assert.deepEqual(response.body, {
    status: "error",
    message: "Rate limiting service unavailable",
    code: "RATE_LIMIT_UNAVAILABLE",
  });
  assert.doesNotMatch(
    JSON.stringify(response.body),
    /credentials-must-not-leak/,
  );
});

let loginLimiterSequence = 0;

function createLoginLimiterApp(emailLimit: number, ipLimit: number) {
  const limitedApp = express();
  limitedApp.use(express.json());
  loginLimiterSequence += 1;
  const [emailLimiter, ipLimiter] = createLoginRateLimiters({
    scope: `login-test-${loginLimiterSequence}`,
    email: { windowMs: 60_000, limit: emailLimit },
    ip: { windowMs: 60_000, limit: ipLimit },
  });
  limitedApp.post("/login", emailLimiter, ipLimiter, (req, res) => {
    res
      .status(req.body.password === "success" ? 200 : 401)
      .json({ status: req.body.password === "success" ? "ok" : "error" });
  });
  return limitedApp;
}

test("login limiter counts failures per canonical email and returns the generic envelope", async () => {
  const limitedApp = createLoginLimiterApp(1, 100);

  await request(limitedApp)
    .post("/login")
    .send({ email: "USER@example.com", password: "wrong" })
    .expect(401);
  const response = await request(limitedApp)
    .post("/login")
    .send({ email: " user@example.com ", password: "wrong" })
    .expect(429);

  assert.deepEqual(response.body, {
    status: "error",
    message: "Too many requests",
  });
});

test("login limiter counts failures per IP independently of email", async () => {
  const limitedApp = createLoginLimiterApp(100, 1);

  await request(limitedApp)
    .post("/login")
    .send({ email: "one@example.com", password: "wrong" })
    .expect(401);
  await request(limitedApp)
    .post("/login")
    .send({ email: "two@example.com", password: "wrong" })
    .expect(429);
});

test("successful login responses are skipped by both login limiters", async () => {
  const limitedApp = createLoginLimiterApp(1, 1);

  await request(limitedApp)
    .post("/login")
    .send({ email: "user@example.com", password: "success" })
    .expect(200);
  await request(limitedApp)
    .post("/login")
    .send({ email: "user@example.com", password: "wrong" })
    .expect(401);
  await request(limitedApp)
    .post("/login")
    .send({ email: "user@example.com", password: "wrong" })
    .expect(429);
});

test("unknown routes return a JSON 404", async () => {
  const response = await request(app).get("/does-not-exist").expect(404);
  assert.equal(response.body.status, "error");
  assert.equal(response.body.message, "Route not found");
  assert.equal("data" in response.body, false);
});

test("tenant routes require a bearer token", async () => {
  const response = await request(app).get("/products").expect(401);
  assert.equal(response.body.status, "error");
  assert.equal(response.body.message, "Bearer access token is required");
});

test("tenant routes reject an invalid bearer token", async () => {
  const response = await request(app)
    .get("/products")
    .set("authorization", "Bearer invalid")
    .expect(401);
  assert.equal(response.body.message, "Invalid or expired access token");
});

test("production tenant routes require a bearer token", async () => {
  const previousEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const response = await request(app).get("/products").expect(401);
    assert.equal(response.body.message, "Bearer access token is required");
  } finally {
    process.env.NODE_ENV = previousEnvironment;
  }
});
