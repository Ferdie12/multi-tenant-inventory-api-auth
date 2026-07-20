# Architecture Report

## Scope

This project implements a multi-tenant e-commerce inventory API with REST, dynamic
product variant schemas, and stock tracked independently per warehouse. GraphQL is
intentionally excluded because the selected scope is REST-only.

## Decisions

- **Node.js + Express 5:** small HTTP surface and straightforward middleware composition.
- **Strict TypeScript ES modules:** extensionless source imports use bundler resolution,
  while esbuild emits a Node.js ESM production bundle.
- **Prisma + PostgreSQL:** Prisma provides a readable data access layer while PostgreSQL
  provides UUIDs, relational constraints, composite uniqueness, and transactional updates.
- **Redis-backed rate limiting:** one managed Redis client shares global, login-email,
  login-IP, and registration counters across API instances. Redis failures return `503`
  for rate-limited traffic rather than falling back to per-process memory. Test keys use a
  process-specific namespace and cleanup never flushes the shared database.
- **Runtime health and lifecycle:** `/health` and `/health/live` are dependency-free
  liveness checks. `/health/ready` probes PostgreSQL and Redis concurrently with independent
  one-second deadlines. Startup connects both dependencies before listening; SIGINT and
  SIGTERM mark readiness unavailable, stop new connections, drain for up to ten seconds,
  and then close both clients.
- **Runtime secrets and proxy trust:** production access-token secrets must be random
  32-byte values encoded as 64 hexadecimal characters, and the public development example
  is rejected. Proxy trust is an explicit non-negative hop count rather than an unrestricted
  boolean.
- **User authentication:** registration creates a global user, tenant, and `OWNER`
  membership atomically. Passwords use salted scrypt hashes; short-lived bearer tokens use
  HMAC-SHA256 signatures and are accepted only while the referenced membership still exists.
  Each membership stores the latest active session generation; registration establishes it and
  every successful login atomically replaces earlier token generations.
- **Bearer-only protected API:** protected routes require the current user membership and role.
  The temporary `x-tenant-api-key` path was retired because it cannot enforce user audit identity,
  membership revocation, roles, or session replacement. The decision and migration consequence are
  recorded in `docs/adr/0002-retire-legacy-api-key-authentication.md`.
- **Tenant scoping:** every tenant-owned lookup includes `tenantId`; middleware derives it
  from the authenticated user's active membership.
- **Dynamic variants:** `Product.variantSchema` is JSON because merchants define their own
  attributes. Joi validates the schema definition and the service validates each variant's
  attributes against that definition.
- **Inventory safety:** stock changes run in a transaction with a guarded conditional
  update. Negative balances and integer overflow are rejected, and the adjustment ledger
  is written only after the stock update succeeds.
- **Warehouse inventory view:** the Warehouse-oriented read model lists registered Stock Levels,
  including zero balances, with active Product and Variant identity. Rows, pagination count, and
  full-result quantity are read in one repeatable-read transaction so one response uses a
  consistent database snapshot.
- **Archive lifecycle:** products, variants, and warehouses can be archived only at zero
  stock. Archived resources are excluded from current catalog and inventory views while
  immutable adjustment and transfer history stays readable. Tenant-scoped product SKUs,
  variant SKUs, and warehouse codes remain reserved after archive so one business
  identifier never refers to multiple historical resources.
- **Transfers:** moving stock between warehouses updates both balances and creates the
  transfer record plus paired ledger entries inside one interactive transaction. A failed
  source withdrawal or destination update rolls back the entire transfer.
- **API onboarding:** `POST /auth/register` atomically creates the user, tenant, and owner
  membership. Subsequent requests use the returned bearer token.
- **Audit identity:** bearer-authenticated adjustments and transfers record the acting user.
  Actor foreign keys use `SET NULL`, preserving immutable inventory history if a user is
  removed.
- **Layering:** routes wire endpoints, controllers handle HTTP input/output, validation
  handles Joi rules, and services contain business decisions. This keeps controllers thin
  and makes the domain rules testable.
- **Response contract:** successful responses use `status`, `message`, and `data`; errors
  keep their HTTP `4xx`/`5xx` status and use `status`, `message`, plus optional validation
  `errors`. Data and errors are not mixed in one payload.
- **OpenAPI contract:** all operations declare stable domain tags and operation IDs, accepted request
  constraints, bearer requirements, success and pagination envelopes, domain response schemas, and
  status-specific error responses. Postman adds executable scenarios and saved response examples.

## AI-assisted development

AI coding tools were used to generate initial Express/Prisma boilerplate, suggest the
layered structure, and review tenant-scoped queries and atomic stock updates. The generated
code was checked against the requirements, simplified into the current controller/service/
validation layout, and verified with HTTP integration tests. No generated code is treated as
trusted without tests and manual review.

## Verification

The project has HTTP tests for registration, login, token tampering, membership revocation,
bearer tenant isolation, user audit identity, dynamic schema validation,
duplicate SKUs, multiple warehouses, negative-stock rejection, concurrent withdrawals,
atomic transfer rollback, total stock summaries, and integer limits.
Runtime tests additionally cover Redis counter sharing and fail-closed behavior, registration
quota semantics, liveness/readiness failures and deadlines, strict startup ordering, and
idempotent graceful shutdown.
Documentation tests cover all OpenAPI operations, inputs, response envelopes, domain schemas, and
common validation/authentication/authorization/conflict/rate-limit errors.
Run `npm test` after configuring the separate `TEST_DATABASE_URL`.
