# Retire legacy tenant API-key authentication

## Status

Accepted on 2026-07-20.

## Context

The first inventory API authenticated protected requests with `x-tenant-api-key`. Human user
authentication was later added with tenant memberships, roles, expiring bearer tokens, membership
revocation, and a latest-login-wins session generation. Keeping two public authentication paths
would let API-key requests bypass user identity, role authorization, membership revocation, and
session replacement.

Early feature specifications described API-key support as a temporary compatibility path. This ADR
supersedes that compatibility requirement.

## Decision

All protected catalog, membership, warehouse, and inventory endpoints accept bearer access tokens
only. Middleware verifies the token and current membership before deriving `userId`, `tenantId`, and
role. Clients must use `POST /auth/register` or `POST /auth/login` to obtain a token.

`x-tenant-api-key` is not part of the public API contract. The existing `Tenant.apiKeyHash` column is
retained only to keep the current migration history compatible; it is not returned to clients or
accepted by middleware. Removing that internal column requires a separate schema migration.

## Consequences

- Every protected request has a current user, membership, tenant, and role context.
- Removing a membership or replacing a session immediately affects authorization.
- Legacy API-key clients must migrate to bearer authentication before using this version.
- OpenAPI, Postman, README, and the printable guide document one authentication mechanism.
