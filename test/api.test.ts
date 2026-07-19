import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";

import { createApp } from "../src/app";
import {
  createLoginRateLimiters,
  createRateLimiter,
} from "../src/middleware/rate-limit";

const app = createApp();

test("health endpoint reports API readiness", async () => {
  const response = await request(app).get("/health").expect(200);
  assert.deepEqual(response.body, {
    status: "ok",
    message: "API is ready",
    data: { service: "multi-tenant-inventory" },
  });
});

test("HTTP responses include security headers and hide the Express fingerprint", async () => {
  const response = await request(app).get("/health").expect(200);

  assert.equal(response.headers["x-powered-by"], undefined);
  assert.ok(response.headers["content-security-policy"]);
  assert.equal(response.headers["x-content-type-options"], "nosniff");
});

test("rate limiter returns a consistent 429 response after the configured limit", async () => {
  const limitedApp = express();
  limitedApp.use(createRateLimiter({ windowMs: 60_000, limit: 1 }));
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

function createLoginLimiterApp(emailLimit: number, ipLimit: number) {
  const limitedApp = express();
  limitedApp.use(express.json());
  const [emailLimiter, ipLimiter] = createLoginRateLimiters({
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
