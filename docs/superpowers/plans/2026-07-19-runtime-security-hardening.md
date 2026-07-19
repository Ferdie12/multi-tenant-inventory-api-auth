# Runtime Security Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make PostgreSQL and Redis explicit runtime dependencies, provide accurate liveness/readiness behavior, enforce strong production token secrets, and share rate-limit counters through Redis.

**Architecture:** Add pure runtime-configuration helpers, one managed `node-redis` client, Redis-backed `express-rate-limit` stores, system health routes, and an injectable lifecycle coordinator. Keep `src/application/web.ts` as composition only; HTTP behavior remains in controllers/routes and dependency decisions remain in services/application modules.

**Tech Stack:** Node.js 22, strict TypeScript ESM, Express 5, Prisma/PostgreSQL, `redis` 6.1, `express-rate-limit` 8.6, `rate-limit-redis` 6.0, Joi, Supertest, and the Node.js test runner through `tsx`.

## Global Constraints

- Use one `REDIS_URL` for every environment; isolate test keys by namespace and never call `FLUSHDB`.
- Redis-backed limiters fail closed with a generic `503` response.
- Registration permits 15 attempts per client IP per hour and counts successful and failed responses.
- Login retains 10 failed responses per canonical email and 50 failed responses per IP per 15 minutes.
- Do not add a dedicated member-creation limiter.
- `TRUST_PROXY` is a non-negative integer hop count and defaults to `0`.
- Production `AUTH_TOKEN_SECRET` is exactly 64 hexadecimal characters representing 32 bytes.
- The public development secret is accepted outside production and rejected in production.
- Liveness never queries dependencies; readiness checks PostgreSQL and Redis in parallel with a one-second deadline.
- Startup connects to both dependencies within five seconds before listening.
- Shutdown drains HTTP requests for at most ten seconds before closing Prisma and Redis.
- Preserve all tenant isolation, role authorization, inventory atomicity, and idempotency behavior.

---

### Task 1: Runtime Security Configuration

**Files:**

- Create: `src/application/runtime-config.ts`
- Modify: `src/security/access-token.ts:13-40`
- Modify: `src/application/web.ts:14-21`
- Create: `test/runtime-config.test.ts`
- Modify: `.env.example`

**Interfaces:**

- Produces: `redisUrl(environment?: NodeJS.ProcessEnv): string`.
- Produces: `trustProxyHops(environment?: NodeJS.ProcessEnv): number`.
- Produces: `authTokenSecret(environment?: NodeJS.ProcessEnv): Buffer` and `assertAuthConfiguration(environment?: NodeJS.ProcessEnv): void`.
- Consumes: `TRUST_PROXY`, `REDIS_URL`, `AUTH_TOKEN_SECRET`, and `NODE_ENV`.

- [x] **Step 1: Write failing configuration tests**

Create `test/runtime-config.test.ts` with focused tests that assert:

```ts
assert.equal(
  redisUrl({ REDIS_URL: "redis://localhost:6379/0" }),
  "redis://localhost:6379/0",
);
assert.throws(() => redisUrl({}), /REDIS_URL is required/);
assert.throws(
  () => redisUrl({ REDIS_URL: "http://localhost" }),
  /redis:\/\/ or rediss:\/\//,
);
assert.equal(trustProxyHops({}), 0);
assert.equal(trustProxyHops({ TRUST_PROXY: "1" }), 1);
assert.throws(
  () => trustProxyHops({ TRUST_PROXY: "true" }),
  /non-negative integer/,
);
```

Add access-token configuration cases for a generated 64-character hexadecimal value, non-hex input, repeated-character input, the documented development secret in development, and rejection of that documented secret in production.

- [x] **Step 2: Run the focused test and verify RED**

Run:

```bash
NODE_ENV=test REDIS_URL=redis://localhost:6379/0 node --env-file-if-exists=.env --import tsx --test test/runtime-config.test.ts
```

Expected: FAIL because `runtime-config.ts` and injectable auth-secret validation do not exist.

- [x] **Step 3: Implement strict runtime configuration**

Create pure helpers that parse `redis:`/`rediss:` URLs and non-negative proxy hop counts. Refactor token signing to decode a validated hexadecimal secret into a 32-byte `Buffer` before passing it to `createHmac`. Define one exported development secret constant so `.env.example` and the production rejection test refer to the same exact value.

The production rule must reject the documented development secret and any repeated-character secret before token creation. Test mode may continue to use a deterministic internal test secret when `AUTH_TOKEN_SECRET` is absent.

- [x] **Step 4: Apply proxy configuration during app composition**

In `createApp`, call:

```ts
const proxyHops = trustProxyHops();
if (proxyHops > 0) app.set("trust proxy", proxyHops);
```

Do not accept boolean `true` or arbitrary subnet text through this environment variable.

- [x] **Step 5: Update the environment example**

Add:

```dotenv
REDIS_URL="redis://localhost:6379/0"
TRUST_PROXY=0
AUTH_TOKEN_SECRET="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
```

The exact example secret must be rejected only when `NODE_ENV=production`.

- [x] **Step 6: Verify Task 1**

Run the focused test, `npm run typecheck`, and the access-token/auth test files. Expected: all pass; existing tokens remain structurally identical, while production signing now requires valid configuration.

---

### Task 2: Shared Redis Rate Limiting

**Files:**

- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/application/redis.ts`
- Modify: `src/middleware/rate-limit.ts`
- Modify: `src/routes/auth.ts`
- Modify: `src/application/web.ts`
- Create: `test/support/redis.ts`
- Modify: `test/api.test.ts`
- Modify: `test/auth.test.ts`

**Interfaces:**

- Produces: `redisClient`, `connectRedis()`, `closeRedis()`, `pingRedis()`, and `rateLimitKeyPrefix(scope: string)`.
- Produces: `createRedisRateLimitStore(scope: string)` returning a `RedisStore`.
- Produces: `createRegistrationRateLimiter(options?: Partial<Options>)`.
- Produces: `createAuthRouter(options?)` so tests can lower only the registration threshold.
- Produces: `clearTestRateLimitKeys()` that removes only the active test prefix.

- [x] **Step 1: Install compatible Redis dependencies**

Run:

```bash
npm install express-rate-limit@^8.6.0 rate-limit-redis@^6.0.0 redis@^6.1.0
```

Expected: `package.json` and `package-lock.json` record mutually compatible versions on Node.js 22.

- [x] **Step 2: Write failing Redis limiter tests**

Extend `test/api.test.ts` to connect to `REDIS_URL`, clear only the process-specific test prefix before each limiter case, and prove:

- Two independently constructed Express apps with the same limiter scope share a counter.
- A Redis command failure produces the standard `503` error envelope and does not run the protected handler.
- Login email/IP semantics and successful-response skipping remain unchanged.

Extend `test/auth.test.ts` with an application configured to use a registration limit of one. The first valid registration must return `201`; the second request from the same IP must return `429`, proving successful registration consumes quota.

- [x] **Step 3: Run focused limiter tests and verify RED**

Run:

```bash
NODE_ENV=test REDIS_URL=redis://localhost:6379/0 node --env-file-if-exists=.env --import tsx --test --test-concurrency=1 test/api.test.ts test/auth.test.ts
```

Expected: FAIL because counters still use process memory and no registration limiter exists.

- [x] **Step 4: Implement the managed Redis client and namespacing**

Create one `node-redis` client from `REDIS_URL`. Guard concurrent `connect()` calls with a shared promise. Register an `error` listener that logs a generic message without connection URLs or credentials. Use these namespaces:

```text
inventory:development:<scope>:
inventory:test:<process.pid>:<scope>:
inventory:production:<scope>:
```

Wrap `sendCommand` so Redis failures become `HttpError(503, "Rate limiting service unavailable", undefined, "RATE_LIMIT_UNAVAILABLE")`. Construct `RedisStore` with that function and the scoped prefix. Keep `passOnStoreError` disabled.

- [x] **Step 5: Move every production limiter to Redis**

Make the global, login-email, login-IP, and registration limiters use distinct Redis store scopes. Preserve injectable `Options.store` for focused middleware tests. Registration defaults to:

```ts
windowMs: 60 * 60 * 1000,
limit: 15,
skipSuccessfulRequests: false,
```

Keep the existing generic `429` envelope and login semantics.

- [x] **Step 6: Wire the registration limiter before the controller**

Refactor the auth router into a factory and wire:

```ts
router.post("/auth/register", registrationLimiter, registerController);
```

Do not add a member-specific limiter. Preserve the existing `OWNER` middleware and global limiter for `/members`.

- [x] **Step 7: Implement safe test-key cleanup**

Use Redis `SCAN`/`scanIterator` for the exact `inventory:test:<process.pid>:*` pattern and delete only returned keys with `UNLINK` or `DEL`. Refuse cleanup unless `NODE_ENV=test`. Never call `FLUSHDB` or `FLUSHALL`.

- [x] **Step 8: Verify Task 2**

Run the focused tests twice consecutively to prove cleanup determinism, then run `npm run typecheck`. Expected: both runs pass and no development-prefixed keys are deleted.

---

### Task 3: Liveness, Readiness, and Runtime Lifecycle

**Files:**

- Create: `src/service/health.ts`
- Create: `src/controller/health.ts`
- Create: `src/routes/health.ts`
- Create: `src/application/lifecycle.ts`
- Modify: `src/application/web.ts`
- Modify: `src/server.ts`
- Modify: `test/api.test.ts`
- Create: `test/lifecycle.test.ts`
- Modify: `src/openapi.ts`
- Modify: `test/documentation.test.ts`

**Interfaces:**

- Produces: `withDeadline<T>(operation: Promise<T>, timeoutMs: number, label: string): Promise<T>`.
- Produces: `checkReadiness(dependencies?, timeoutMs?: number): Promise<ReadinessResult>`.
- Produces: `createHealthRouter(options?)` serving `/health/live`, `/health/ready`, and backward-compatible `/health` liveness.
- Produces: `startApplication(options?)` and `shutdownApplication(options?)` with injectable connections, listener, timers, and exit behavior.

- [x] **Step 1: Write failing HTTP health tests**

Through Supertest, assert:

- `/health/live` and `/health` return `200` without calling readiness probes.
- `/health/ready` returns `200` when PostgreSQL and Redis probes succeed.
- `/health/ready` returns a generic `503` when either probe rejects.
- `/health/ready` returns `503` when a probe exceeds one second.
- Health routes are mounted before the Redis-backed global limiter so liveness remains available during Redis failure.

- [x] **Step 2: Write failing lifecycle tests**

Use injected spies/promises to prove:

- Listening happens only after both dependency connections resolve.
- Connection rejection or a five-second deadline prevents listening and requests non-zero exit behavior.
- Shutdown marks readiness false before closing the HTTP listener.
- Active requests receive up to ten seconds to drain.
- A drain timeout closes remaining HTTP connections, then closes Prisma and Redis exactly once.

- [x] **Step 3: Run focused health/lifecycle tests and verify RED**

Run:

```bash
NODE_ENV=test REDIS_URL=redis://localhost:6379/0 node --env-file-if-exists=.env --import tsx --test --test-concurrency=1 test/api.test.ts test/lifecycle.test.ts
```

Expected: FAIL because readiness and injectable lifecycle coordination do not exist.

- [x] **Step 4: Implement dependency health behavior**

Run PostgreSQL `SELECT 1` and Redis `PING` concurrently. Apply an independent one-second deadline to each probe. Return dependency names and boolean state internally, but expose only a generic service status through HTTP. A shutting-down state must short-circuit readiness to unavailable.

- [x] **Step 5: Add thin system controller and routes**

Keep response handling in the controller and route wiring outside `web.ts`. Mount health routes before the global limiter. Preserve `/health` as a liveness alias for existing clients and add canonical `/health/live` and `/health/ready` routes.

- [x] **Step 6: Implement startup and shutdown coordination**

Connect Prisma and Redis in parallel behind a five-second deadline before calling `listen`. Make shutdown idempotent. On `SIGINT`/`SIGTERM`, set shutting-down state, call `server.close()`, race the drain against ten seconds, call `server.closeAllConnections()` after timeout, then close Prisma and Redis. Avoid calling `process.exit()` inside testable helpers; inject or confine it to `server.ts`.

- [x] **Step 7: Document the health contract in OpenAPI**

Add `/health/live` and `/health/ready` with stable operation IDs. Document `200` liveness, `200` readiness, and `503` unavailable responses while retaining `/health` compatibility.

- [x] **Step 8: Verify Task 3**

Run the focused HTTP, lifecycle, documentation, typecheck, and build checks. Expected: all pass, and a manual run with Redis stopped fails startup within five seconds without accepting traffic.

---

### Task 4: Documentation, Full Verification, and Review

**Files:**

- Modify: `README.md`
- Modify: `docs/running-and-testing-guide.md`
- Modify: `docs/architecture-report.md`
- Modify: `.env.example`
- Modify: `.scratch/active_feature.json`

**Interfaces:**

- Consumes: the completed runtime configuration, limiter, health, and lifecycle contracts.
- Produces: reproducible local and production setup instructions.

- [x] **Step 1: Update setup documentation**

Document starting Redis, `REDIS_URL`, `TRUST_PROXY`, the development-only example secret, `openssl rand -hex 32` for production, liveness/readiness behavior, fail-closed Redis behavior, the 15/hour registration threshold, and the absence of a dedicated member limiter.

- [x] **Step 2: Run the full verification packet**

Run:

```bash
npm run db:generate
NODE_ENV=test REDIS_URL=redis://localhost:6379/0 npm test
npm run typecheck
npm run build
npx prisma validate
npm audit --omit=dev
git diff --check
```

Expected: every command exits zero; all Redis test keys are process-prefixed; no secret, Redis credential, stack trace, or connection URL appears in test output.

- [x] **Step 3: Run correctness and security review**

Review the diff against `.scratch/features/runtime-security-hardening/spec.md`. Verify tenant-owned queries are unchanged, health endpoints cannot leak dependency errors, the production example secret is rejected, Redis failures never bypass a limiter, and shutdown cannot close dependencies before draining requests.

- [x] **Step 4: Run simplification review**

Remove duplicate timeout helpers, unnecessary wrappers around `node-redis`, dead memory-store production paths, speculative member limiting, and unused configuration variables. Retain dependency injection only where it supports deterministic lifecycle or failure tests.

- [x] **Step 5: Mark local feature state reviewed**

Change `.scratch/active_feature.json` status from `planning` to `reviewed`. Do not commit or delete `.scratch/` without explicit user authorization.

## Self-Review

- Spec coverage: every accepted health, secret, Redis, proxy, rate-limit, startup, shutdown, documentation, and test-isolation requirement maps to a task.
- Placeholder scan: no deferred implementation marker is present; each behavior has an explicit test seam and expected result.
- Type consistency: Redis, configuration, health, and lifecycle interfaces are introduced before their consumers.
- Scope control: no database migration, member limiter, Redis cache/session/queue, Kubernetes manifest, or tenant/inventory behavior change is included.
