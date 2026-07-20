# Multi-tenant inventory REST API

A strict TypeScript API using Node.js, Express, Joi, Prisma, PostgreSQL, and Redis. It supports authenticated users, tenant memberships and roles, tenant-isolated products, dynamic variant schemas, multiple warehouses, atomic stock adjustments, and an immutable adjustment ledger.

## Setup

Requirements: Node.js 22+, PostgreSQL, and Redis. Docker is not required. Start Redis with your operating system's service manager or run `redis-server` locally before starting the API.

Create separate application and test databases with your PostgreSQL administrator user:

```bash
createdb -U postgres inventory
createdb -U postgres inventory_test
```

If your administrator role is not named `postgres`, replace it with your local PostgreSQL
role. Copy the environment template and replace `YOUR_PASSWORD` with that role's password:

```bash
npm install
cp .env.example .env
npm run db:generate
npm run db:migrate
npm run db:migrate:test
npm test
npm run dev
```

The expected environment variables are:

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

`DATABASE_URL` stores development data. `TEST_DATABASE_URL` is intentionally separate
because the test suite clears its data between cases. Tests refuse to start unless the
test URL points to a different database whose name contains `test`.

The documented token secret is intentionally usable only for local development and tests.
Production requires a different random 32-byte secret encoded as exactly 64 hexadecimal
characters. Generate one with `openssl rand -hex 32` and store it in your deployment's
secret manager. The process rejects the public example, placeholders, repeated-character
values, non-hex values, and incorrect lengths when `NODE_ENV=production`.

`TRUST_PROXY` is the number of trusted reverse-proxy hops and defaults to `0`. Set it to
the exact hop count for your deployment; boolean values such as `true` are rejected.

After startup, verify the API:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/health/ready
```

`/health` and `/health/live` report only process liveness. `/health/ready` checks PostgreSQL
and Redis concurrently with a one-second deadline and returns a generic `503` if either is
unavailable. The server connects to both dependencies before listening. During SIGINT or
SIGTERM it stops accepting requests, allows active requests up to ten seconds to finish,
and then closes PostgreSQL and Redis.

The server listens on `PORT=3000` by default.

For a production-style run, compile once and start the emitted JavaScript without
development dependencies:

```bash
npm run build
npm start
```

## Submission artifacts

- [`docs/architecture-report.md`](docs/architecture-report.md) explains architecture
  decisions, trade-offs, testing, and how AI assistance was reviewed.
- [`docs/adr/0002-retire-legacy-api-key-authentication.md`](docs/adr/0002-retire-legacy-api-key-authentication.md)
  records why protected routes are bearer-only.
- [`docs/running-and-testing-guide.md`](docs/running-and-testing-guide.md) is the readable
  source guide for setup, Postman flow, and verification.
- [`output/pdf/multi-tenant-inventory-guide.pdf`](output/pdf/multi-tenant-inventory-guide.pdf)
  is the printable setup and demonstration guide.
- [`output/postman/multi-tenant-inventory.postman_collection.json`](output/postman/multi-tenant-inventory.postman_collection.json)
  contains the executable REST scenarios and saved response examples.

The printable guide is reproducible with `python3 scripts/generate-pdf-guide.py` when ReportLab is
available in the Python environment.

## Verification commands

```bash
npm run db:generate
npm test
npm run typecheck
npm run build
npx prisma validate
npm audit --omit=dev
```

## Code map

- `src/application/web.ts` assembles Express; `src/app.ts` is a compatibility export.
- `src/application/database.ts` and `src/application/redis.ts` own the shared runtime clients.
- `src/application/lifecycle.ts` coordinates dependency startup and graceful shutdown.
- `src/routes/` wires HTTP endpoints to thin controllers.
- `src/controller/` translates validated HTTP input into service calls and responses.
- `src/service/` contains catalog and atomic inventory business rules.
- `src/validation/` contains Joi request schemas and dynamic variant-attribute validation.
- `src/middleware/user-auth.ts` verifies bearer tokens and active memberships.
- `src/middleware/tenant.ts` derives tenant context from bearer authentication.
- `src/error/response-error.ts` contains shared HTTP errors and final error responses.

## User authentication and tenant context

Registering creates a user, tenant, and `OWNER` membership atomically. Passwords are
stored using versioned salted scrypt hashes. New registration and member passwords must be
9–128 Unicode characters, include an uppercase letter and a punctuation mark or symbol,
and contain no control characters. Login accepts 1–128 characters so existing legacy
passwords remain usable; successful legacy logins are upgraded to the current hash format.
The returned access token identifies a user membership and establishes that user's active
session. Middleware verifies its HMAC signature, session generation, and current membership
record before deriving `userId`, `tenantId`, and role.

```bash
curl -X POST http://localhost:3000/auth/register \
  -H 'content-type: application/json' \
  -d '{"tenantName":"Acme","name":"Owner","email":"owner@example.com","password":"Correct horse battery staple!"}'
```

Use the returned token on catalog and inventory requests:

```bash
curl http://localhost:3000/products \
  -H 'authorization: Bearer ACCESS_TOKEN'
```

`POST /auth/login` issues the only active access token generation for the user. A later
successful login replaces every earlier token; requests using a replaced token return
`401 SESSION_REPLACED`. `GET /auth/me` returns the active user, tenant, and membership role.
Removing the membership immediately prevents the token from authorizing further requests.
Inventory adjustments and transfers made through bearer authentication record
`performedByUserId`.

Deploying the single-session migration invalidates tokens issued by earlier application
versions because they do not carry a session generation. Users must log in again once after
deployment. The rule limits active token generations, not physical devices: copying the current
bearer token still copies the same logical session.

Login accepts only `email` and `password`; the login password rule remains backward-compatible
with existing accounts. Registration atomically creates the user's tenant
and `OWNER` membership, and a database unique constraint prevents that user from joining or
creating a second tenant. `OWNER` controls membership; both `OWNER` and `ADMIN` can
manage catalog and inventory resources. New members can only be created as `ADMIN`.

Protected endpoints are bearer-only. The earlier `x-tenant-api-key` compatibility path is retired
because it cannot represent user identity, membership revocation, role authorization, or session
replacement. See
[`docs/adr/0002-retire-legacy-api-key-authentication.md`](docs/adr/0002-retire-legacy-api-key-authentication.md).

## OpenAPI and Swagger

Start the API and open [http://localhost:3000/docs](http://localhost:3000/docs) for the
interactive Swagger UI. The OpenAPI 3.1 document is available at
[http://localhost:3000/openapi.json](http://localhost:3000/openapi.json).
Operations document request constraints, success envelopes, pagination, domain response schemas,
and status-specific validation, authentication, authorization, conflict, throttling, and dependency
errors.

Stock clients must send an `Idempotency-Key` header for adjustments and transfers.
Repeating the same key and payload returns the original operation without changing stock;
reusing the key with another payload returns `409 IDEMPOTENCY_CONFLICT`.

## Response format

Successful responses keep the HTTP status code and use a predictable envelope:

```json
{
  "status": "ok",
  "message": "Product created successfully",
  "data": {
    "id": "...",
    "name": "Phone"
  }
}
```

Errors keep their `4xx` or `5xx` HTTP status and do not include `data`:

```json
{
  "status": "error",
  "message": "Request validation failed",
  "errors": ["\"sku\" is required"]
}
```

The optional `errors` array is included for validation details. Internal server errors
return a generic message and never expose stack traces.

## Dynamic variants

The keys in `variantSchema` are merchant-defined. Supported types are `string`, `number`, and `boolean`. String rules may use `values`; number rules may use `min` and `max`; any rule may be `required`.

```bash
curl -X POST http://localhost:3000/products \
  -H 'content-type: application/json' \
  -H 'authorization: Bearer ACCESS_TOKEN' \
  -d '{
    "name":"Phone",
    "sku":"PHONE",
    "variantSchema":{
      "color":{"type":"string","required":true,"values":["black","white"]},
      "storage":{"type":"number","required":true,"min":128,"max":512},
      "refurbished":{"type":"boolean"}
    }
  }'

curl -X POST http://localhost:3000/products/PRODUCT_ID/variants \
  -H 'content-type: application/json' \
  -H 'authorization: Bearer ACCESS_TOKEN' \
  -d '{"sku":"PHONE-BLACK-256","attributes":{"color":"black","storage":256,"refurbished":false}}'
```

## REST endpoints

Import `output/postman/multi-tenant-inventory.postman_collection.json` into Postman
to run the automated API test cases. Start the API, select the collection, then click
**Run collection** and keep the requests in their existing order. Test scripts save bearer
access tokens and resource IDs in collection variables automatically. Each run also creates a
unique suffix, so the collection can be run repeatedly without duplicate SKU or warehouse
code conflicts.

If an active Postman environment already contains a variable with the same ID name, the
scripts refresh that environment value too, so an old environment value cannot override
the newly generated collection value.

The collection covers smoke checks, authentication, the complete catalog/inventory happy
path, request validation, stock and transfer business rules, and tenant isolation. To
regenerate it after changing the generator, run `npm run postman:generate`.

Every collection request now includes a saved response example for the status asserted by
its test script. This includes the variant success response (`201`), the dynamic-schema
validation error (`400`), authentication errors, stock business errors, tenant-isolation
errors, and the product/summary requests with both success and error examples. Open a
request's **Examples** menu in Postman to view a response without sending the request.

| Method               | Path                                                                   | Purpose                                     |
| -------------------- | ---------------------------------------------------------------------- | ------------------------------------------- |
| `GET`                | `/health`, `/health/live`                                              | Process liveness                            |
| `GET`                | `/health/ready`                                                        | PostgreSQL and Redis readiness              |
| `POST`               | `/auth/register`                                                       | Create a tenant and its first owner user    |
| `POST`               | `/auth/login`                                                          | Authenticate a user for a tenant membership |
| `GET`                | `/auth/me`                                                             | Read the active user, tenant, and role      |
| `GET, POST`          | `/members`                                                             | List tenant members or create an ADMIN      |
| `PATCH, DELETE`      | `/members/:membershipId`                                               | Change or remove an ADMIN membership        |
| `POST`               | `/products`                                                            | Create a schema-driven product              |
| `GET`                | `/products?page=1&limit=50&search=linen`                               | List products with variants and pagination  |
| `GET, PATCH, DELETE` | `/products/:productId`                                                 | Read, update, or archive a product          |
| `POST`               | `/products/:productId/variants`                                        | Create and validate a variant               |
| `GET`                | `/products/:productId/variants`                                        | List active product variants                |
| `GET, PATCH, DELETE` | `/products/:productId/variants/:variantId`                             | Read, update, or archive a variant          |
| `POST`               | `/warehouses`                                                          | Create a warehouse                          |
| `GET`                | `/warehouses?page=1&limit=50&search=jakarta`                           | List active warehouses                      |
| `GET, PATCH, DELETE` | `/warehouses/:warehouseId`                                             | Read, update, or archive a warehouse        |
| `GET`                | `/warehouses/:warehouseId/inventory?page=1&limit=50&search=linen`      | List registered variants and total quantity |
| `POST`               | `/inventory/adjustments`                                               | Atomically add or remove stock              |
| `POST`               | `/inventory/transfers`                                                 | Atomically move stock between warehouses    |
| `GET`                | `/inventory?variantId=...&warehouseId=...&page=1&limit=50`             | Read stock levels with pagination           |
| `GET`                | `/inventory/summary?variantId=...&page=1&limit=50`                     | Read per-warehouse stock plus total         |
| `GET`                | `/inventory/adjustments?variantId=...&warehouseId=...&page=1&limit=50` | Read the adjustment ledger with pagination  |
| `GET`                | `/inventory/adjustments/:adjustmentId`                                 | Read one tenant-owned adjustment            |
| `GET`                | `/inventory/transfers`                                                 | List stock transfers                        |
| `GET`                | `/inventory/transfers/:transferId`                                     | Read one tenant-owned transfer              |

## Archive lifecycle

Product, variant, and warehouse `DELETE` requests archive records instead of removing
them permanently. A resource with positive stock returns `409 Conflict`; after its stock
reaches zero, archive returns `204 No Content`. Archived resources no longer appear in
active catalog, warehouse, inventory, or inventory-summary views, while adjustment and
transfer history remains readable.

Product SKUs, variant SKUs, and warehouse codes are permanent tenant-scoped identifiers.
Archiving does not release them for reuse, so creating another resource with an archived
identifier returns `409 Conflict`. Requests for an already archived resource return `404`.

`GET /warehouses/:warehouseId/inventory` provides the Warehouse-oriented current view. It
returns Warehouse identity, `totalQuantity` across all matching pages, and paginated Variant
rows with Product identity, SKU, attributes, quantity, and stock update time. A Stock Level
whose quantity returned to zero remains visible; a catalog Variant that never had a Stock Level
at that Warehouse is not synthesized. Archived Warehouses return `404`, while archived Products
and Variants are excluded.

List endpoints keep `data` as an array and return pagination metadata outside it:

```json
{
  "pagination": {
    "page": 1,
    "limit": 10,
    "totalItems": 25,
    "totalPages": 3,
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

The product, warehouse, and warehouse-inventory list endpoints accept an optional
`search` query parameter. The value is trimmed and matched case-insensitively as a
partial string; an empty or whitespace-only value preserves the unfiltered behavior.
Product search covers product name, product SKU, and active variant SKU. Warehouse search
covers warehouse name and code. Warehouse-inventory search covers product name, product
SKU, and variant SKU. Pagination metadata and warehouse `totalQuantity` are calculated
after the search filter. Dynamic JSON variant attributes are returned but are not part of
the search contract.

Global, login, and registration counters are shared through `REDIS_URL`; protected
requests fail with `503` if Redis cannot enforce a limit. Login allows 10 failed responses
per canonical email and 50 failed responses per IP every 15 minutes, while successful
login responses do not consume quota. Registration allows 15 attempts per IP per hour and
counts both successful and failed requests because password hashing is expensive. Member
creation has no dedicated limiter beyond the global limiter and authorization checks.

Adjustment example:

```bash
curl -X POST http://localhost:3000/inventory/adjustments \
  -H 'content-type: application/json' \
  -H 'authorization: Bearer ACCESS_TOKEN' \
  -H 'idempotency-key: opening-stock-001' \
  -d '{"variantId":"VARIANT_ID","warehouseId":"WAREHOUSE_ID","delta":10,"reason":"opening stock"}'
```

Negative `delta` values remove stock. An adjustment that would make the balance negative returns `409 Conflict` and is rolled back without a ledger entry.

Transfer example:

```bash
curl -X POST http://localhost:3000/inventory/transfers \
  -H 'content-type: application/json' \
  -H 'authorization: Bearer ACCESS_TOKEN' \
  -H 'idempotency-key: rebalance-001' \
  -d '{"variantId":"VARIANT_ID","sourceWarehouseId":"JAKARTA_ID","targetWarehouseId":"MEDAN_ID","quantity":5,"reason":"rebalancing"}'
```

The transfer updates both warehouses and writes its ledger entries in one transaction.
