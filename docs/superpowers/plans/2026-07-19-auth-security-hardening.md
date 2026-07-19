# Auth Security Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce the approved password policy for new credentials, canonicalize user email identity, upgrade password hashes without locking out existing users, and throttle repeated login failures.

**Architecture:** Keep request rules in shared Joi schemas, keep password storage details behind `src/security/password.ts`, and keep HTTP throttling in middleware wired by the auth router. Preserve the existing public endpoints and migrate legacy hashes opportunistically after successful login.

**Tech Stack:** Node.js 22, strict TypeScript ES modules, Express 5, Joi, Prisma/PostgreSQL, OpenAPI 3.1, Supertest, and the built-in Node.js test runner through `tsx`.

## Global Constraints

- New passwords contain 9–128 Unicode code points, at least one Unicode uppercase letter, and at least one Unicode punctuation or symbol character; whitespace does not count as a symbol and control characters are rejected.
- Login accepts existing 1–128 character passwords without applying the new composition policy.
- Email is trimmed, lowercased, validated, and limited to 254 characters everywhere.
- New hashes use `scrypt$v2$32768$8$3$<salt>$<digest>` with 64 MiB `maxmem`; legacy hashes remain verifiable and are rehashed after successful login.
- Login throttling allows 10 failures per canonical email and 50 failures per IP in 15 minutes, skips successful responses, and returns the standard JSON 429 envelope.
- Preserve tenant isolation and do not modify the unrelated existing `package.json` change.

---

### Task 1: Password Policy and Canonical Email

**Files:**

- Create: `src/validation/identity.ts`
- Modify: `src/validation/auth.ts`
- Modify: `src/validation/member.ts`
- Test: `test/auth.test.ts`
- Test: `test/inventory-completion.test.ts`

**Interfaces:**

- Produces: `emailInput`, `newPasswordInput`, and `loginPasswordInput` Joi schemas.
- Consumes: `POST /auth/register`, `POST /auth/login`, and `POST /members`.

- [x] Add HTTP tests for the complete password matrix and uppercase member email login.
- [x] Run the focused tests and confirm they fail on the current length-only policy and member email behavior.
- [x] Implement the shared schemas and use them in auth/member validation.
- [x] Update existing test credentials to valid new passwords and rerun the focused tests to green.

### Task 2: Versioned Scrypt and Legacy Rehash

**Files:**

- Modify: `src/security/password.ts`
- Modify: `src/service/auth.ts`
- Test: `test/auth.test.ts`

**Interfaces:**

- Produces: `hashPassword(password): Promise<string>` and `verifyPassword(password, encodedHash): Promise<{ matches: boolean; needsRehash: boolean }>`.
- Consumes: legacy `scrypt$<salt>$<digest>` and v2 `scrypt$v2$32768$8$3$<salt>$<digest>` values.

- [x] Add a failing HTTP test that seeds a legacy hash, logs in, and observes a v2 replacement.
- [x] Add focused security-helper tests for v2 formatting and malformed/unsupported parameter rejection.
- [x] Implement explicit safe scrypt options, legacy verification, and the structured verification result.
- [x] Rehash a matching legacy credential during login; use target-cost dummy verification for absent users and failed legacy matches.
- [x] Rerun focused auth tests to green.

### Task 3: Login Failure Throttling

**Files:**

- Modify: `src/middleware/rate-limit.ts`
- Modify: `src/routes/auth.ts`
- Test: `test/api.test.ts`

**Interfaces:**

- Produces: configurable email and IP login limiters using the existing `express-rate-limit` package.
- Consumes: normalized `req.body.email`, falling back safely for malformed input.

- [x] Add failing Supertest cases for email threshold, IP threshold, success skipping, and consistent 429 responses.
- [x] Implement injectable limiter factories and wire both before `loginController`.
- [x] Rerun focused API/auth tests to green.

### Task 4: Email Migration and Contract Artifacts

**Files:**

- Create: `prisma/migrations/20260719140000_auth_security_hardening/migration.sql`
- Modify: `src/openapi.ts`
- Modify: `README.md`
- Modify: `scripts/generate-postman-collection.ts`
- Modify: `output/postman/multi-tenant-inventory.postman_collection.json`
- Test: `test/documentation.test.ts`
- Test: `test/postman-collection.test.ts`

**Interfaces:**

- Produces: canonical lowercase database email invariant and public documentation matching the new password rules.

- [x] Add failing OpenAPI/Postman assertions for the new creation and backward-compatible login constraints.
- [x] Add a SQL migration that aborts on canonical collisions or overlength emails, canonicalizes valid rows, and adds the canonical email CHECK constraint.
- [x] Update schemas, examples, fixtures, and regenerate the Postman artifact.
- [x] Run test migration, focused contract tests, and migration validation.

### Task 5: Full Verification and Review

- [x] Run `npm run db:migrate:test`.
- [x] Run `npm test`.
- [x] Run `npm run typecheck`.
- [x] Run `npm run build`.
- [x] Run Prettier checks and `git diff --check`.
- [x] Review every changed file for correctness, unnecessary abstraction, secret leakage, and accidental inclusion of `package.json`.
