import assert from "node:assert/strict";
import test from "node:test";

import { redisUrl, trustProxyHops } from "../src/application/runtime-config";
import { authTokenSecret } from "../src/security/access-token";
import { createApp } from "../src/app";

const developmentExampleSecret =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

test("Redis configuration accepts only explicit Redis connection URLs", () => {
  assert.equal(
    redisUrl({ REDIS_URL: "redis://localhost:6379/0" }),
    "redis://localhost:6379/0",
  );
  assert.throws(() => redisUrl({}), /REDIS_URL is required/);
  assert.throws(
    () => redisUrl({ REDIS_URL: "http://localhost:6379" }),
    /redis:\/\/ or rediss:\/\//,
  );
});

test("proxy trust accepts only a non-negative hop count", () => {
  assert.equal(trustProxyHops({}), 0);
  assert.equal(trustProxyHops({ TRUST_PROXY: "0" }), 0);
  assert.equal(trustProxyHops({ TRUST_PROXY: "1" }), 1);
  assert.throws(
    () => trustProxyHops({ TRUST_PROXY: "true" }),
    /TRUST_PROXY must be a non-negative integer/,
  );
  assert.throws(
    () => trustProxyHops({ TRUST_PROXY: "-1" }),
    /TRUST_PROXY must be a non-negative integer/,
  );
});

test("access-token secrets use 32 hexadecimal bytes and reject unsafe production values", () => {
  const generatedSecret = "0123456789abcdef".repeat(3) + "fedcba9876543210";
  assert.equal(
    authTokenSecret({
      NODE_ENV: "production",
      AUTH_TOKEN_SECRET: generatedSecret,
    }).length,
    32,
  );
  assert.equal(
    authTokenSecret({
      NODE_ENV: "development",
      AUTH_TOKEN_SECRET: developmentExampleSecret,
    }).length,
    32,
  );
  assert.throws(
    () =>
      authTokenSecret({
        NODE_ENV: "production",
        AUTH_TOKEN_SECRET: developmentExampleSecret,
      }),
    /must not use a repeated pattern/,
  );
  assert.throws(
    () =>
      authTokenSecret({
        NODE_ENV: "production",
        AUTH_TOKEN_SECRET: "a".repeat(64),
      }),
    /must not repeat one character/,
  );
  assert.throws(
    () =>
      authTokenSecret({
        NODE_ENV: "production",
        AUTH_TOKEN_SECRET: "deadbeef".repeat(8),
      }),
    /must not use a repeated pattern/,
  );
  assert.throws(
    () =>
      authTokenSecret({
        NODE_ENV: "production",
        AUTH_TOKEN_SECRET: "z".repeat(64),
      }),
    /64 hexadecimal characters/,
  );
});

test("test environment uses one isolated token secret per process", () => {
  assert.deepEqual(
    authTokenSecret({
      NODE_ENV: "test",
      AUTH_TOKEN_SECRET: "local-only-value",
    }),
    authTokenSecret({ NODE_ENV: "test" }),
  );
});

test("application applies the configured proxy hop count", () => {
  const previous = process.env.TRUST_PROXY;
  process.env.TRUST_PROXY = "1";
  try {
    assert.equal(createApp().get("trust proxy"), 1);
  } finally {
    if (previous === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = previous;
  }
});
