# Architecture Report

## Scope

This project implements a multi-tenant e-commerce inventory API with REST, dynamic
product variant schemas, and stock tracked independently per warehouse. GraphQL is
intentionally excluded because the selected scope is REST-only.

## Decisions

- **Node.js + Express 5:** small HTTP surface and straightforward middleware composition.
- **Strict TypeScript ES modules:** keeps runtime boundaries explicit while NodeNext preserves standard ESM imports.
- **Prisma + PostgreSQL:** Prisma provides a readable data access layer while PostgreSQL
  provides UUIDs, relational constraints, composite uniqueness, and transactional updates.
- **User authentication:** registration creates a global user, tenant, and `OWNER`
  membership atomically. Passwords use salted scrypt hashes; short-lived bearer tokens use
  HMAC-SHA256 signatures and are accepted only while the referenced membership still exists.
- **Tenant scoping:** every tenant-owned lookup includes `tenantId`; middleware normally
  derives it from the authenticated user's active membership. The previous tenant API-key
  flow remains temporarily supported for backward compatibility.
- **Dynamic variants:** `Product.variantSchema` is JSON because merchants define their own
  attributes. Joi validates the schema definition and the service validates each variant's
  attributes against that definition.
- **Inventory safety:** stock changes run in a transaction with a guarded conditional
  update. Negative balances and integer overflow are rejected, and the adjustment ledger
  is written only after the stock update succeeds.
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

## AI-assisted development

AI coding tools were used to generate initial Express/Prisma boilerplate, suggest the
layered structure, and review tenant-scoped queries and atomic stock updates. The generated
code was checked against the requirements, simplified into the current controller/service/
validation layout, and verified with HTTP integration tests. No generated code is treated as
trusted without tests and manual review.

## Verification

The project has HTTP tests for registration, login, token tampering, membership revocation,
bearer and API-key tenant isolation, user audit identity, dynamic schema validation,
duplicate SKUs, multiple warehouses, negative-stock rejection, concurrent withdrawals,
atomic transfer rollback, total stock summaries, and integer limits.
Run `npm test` after configuring the separate `TEST_DATABASE_URL`.
