# Running and Testing Guide

## 1. Project scope

This project is a REST-only multi-tenant inventory API built with strict TypeScript, Node.js, Express,
Prisma, PostgreSQL, Redis, and Joi. It demonstrates authenticated users with tenant memberships,
dynamic product variant schemas, tenant-isolated catalog data, stock per warehouse,
atomic adjustments, and atomic warehouse transfers.

## 2. Prerequisites

- Node.js 22 or newer
- npm
- PostgreSQL running locally
- Redis running locally
- Postman for the guided API demonstration

Docker and GraphQL are intentionally not used.

## 3. Database setup

Create separate application and test databases:

```bash
createdb -U postgres inventory
createdb -U postgres inventory_test
```

Copy `.env.example` to `.env`, then replace `YOUR_PASSWORD` with your PostgreSQL
password. If your PostgreSQL administrator role is not `postgres`, change the username
in both URLs.

```dotenv
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/inventory?schema=public"
TEST_DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/inventory_test?schema=public"
PORT=3000
REDIS_URL="redis://localhost:6379/0"
TRUST_PROXY=0
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=1000
REGISTER_RATE_LIMIT_WINDOW_MS=3600000
REGISTER_RATE_LIMIT_MAX=15
AUTH_TOKEN_SECRET="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
AUTH_TOKEN_TTL_SECONDS=3600
```

The databases are deliberately separate because integration tests clear test data.
The test guard refuses to reset the application database.

Start Redis through your system service or with `redis-server`. The single `REDIS_URL`
is used for every limiter; tests isolate their keys by process prefix and never clear the
whole Redis database. The public hexadecimal token secret above is for local use only.
For production, generate a different secret with `openssl rand -hex 32` and keep it in a
secret manager. Set `TRUST_PROXY` to the exact number of reverse-proxy hops, leaving it at
`0` when the API receives traffic directly.

## 4. Install, migrate, and run

```bash
npm install
npm run db:generate
npm run db:migrate
npm run db:migrate:test
npm test
npm run dev
```

Verify liveness with `curl http://localhost:3000/health/live` and dependency readiness
with `curl http://localhost:3000/health/ready`. The compatibility route `/health` remains
a liveness check. Readiness returns `503` when PostgreSQL or Redis cannot respond within
one second. Startup does not listen until both dependencies connect; shutdown drains active
requests for at most ten seconds before closing both clients.

Redis stores the global and authentication counters. A Redis outage therefore fails
rate-limited requests closed with `503`, instead of silently disabling protection.
Registration permits 15 requests per IP per hour and counts successes and failures. Login
permits 10 failures per canonical email and 50 failures per IP per 15 minutes. There is no
extra member-creation limiter beyond the global limiter and owner authorization.

## 5. Postman demonstration

Import `output/postman/multi-tenant-inventory.postman_collection.json`, start the API,
and run the collection in its existing order. The scripts automatically save and reuse
the bearer access tokens, product ID, variant ID, warehouse IDs, and unique idempotency keys.

Manual click-through order:

1. Register an owner user and tenant, log in, and verify `/auth/me` plus bearer access.
2. Create product with dynamic schema using the registration token.
3. Register a second owner only for tenant-isolation checks.
4. Create valid variant.
5. Create Jakarta warehouse.
6. Create Bandung warehouse.
7. Add opening stock.
8. Remove stock or transfer stock.
9. Read stock levels and inventory summary.

Opening a saved Example does not execute scripts. Use **Send** or **Run collection** to
populate variables from real responses.

## 6. Expected business flow

The product defines flexible attributes such as `color`, `storage`, and `refurbished`.
A variant is accepted only when its attributes satisfy that product schema. Stock is
stored independently for each `(tenantId, variantId, warehouseId)` combination.

If Jakarta contains five units and a withdrawal requests six, the adjustment returns
`409 Insufficient stock`. A following GET request returns `200` and quantity five,
proving that the rejected withdrawal did not change stock.

Transfers debit the source, credit the destination, create a transfer record, and write
two ledger entries in one transaction. Any failed step rolls back the entire transfer.

Adjustment and transfer requests require an `Idempotency-Key` header. Replaying the same key and
payload returns the original operation without applying stock twice; reusing a key for another
payload returns `409 IDEMPOTENCY_CONFLICT`.

Protected routes accept bearer access tokens only. The retired `x-tenant-api-key` compatibility path
is documented in `docs/adr/0002-retire-legacy-api-key-authentication.md`.

Swagger UI is available at `http://localhost:3000/docs`. Its OpenAPI document includes request and
response schemas, pagination envelopes, bearer requirements, and status-specific error responses.

## 7. Verification

```bash
npm test
npm run typecheck
npm run build
npx prisma validate
npm audit --omit=dev
```

The HTTP integration tests cover authentication, tenant isolation, variant validation,
multi-warehouse stock, negative-stock rejection, concurrent withdrawal, integer limits,
transfer rollback, archive lifecycle, idempotency, latest-login-wins sessions, Warehouse inventory,
server-side search, OpenAPI response contracts, and the Postman response contract.

Architecture decisions and AI-assisted development disclosure are documented in
`docs/architecture-report.md`.

The printable guide can be regenerated with `python3 scripts/generate-pdf-guide.py` when ReportLab
is available in the Python environment.
