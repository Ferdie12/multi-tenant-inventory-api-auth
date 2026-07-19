# Improve OpenAPI and Swagger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Swagger UI an accurate, navigable description of all 31 HTTP operations without changing application behavior.

**Architecture:** Keep `src/openapi.ts` as the public composition module consumed by the documentation controller. Describe operations with reusable OpenAPI components so authentication, pagination, request validation, success envelopes, and error envelopes stay consistent. Verify the generated document through the public `/openapi.json` HTTP endpoint with Supertest.

**Tech Stack:** Strict TypeScript ES modules, Express 5, OpenAPI 3.1, Swagger UI, Node.js test runner through `tsx`, and Supertest.

## Global Constraints

- Do not change route behavior, authentication, authorization, tenant isolation, persistence, or inventory rules.
- Keep `src/application/web.ts` as composition only.
- Test observable documentation behavior through `/openapi.json` with Supertest.
- Keep OpenAPI constraints aligned with the Joi validators in `src/validation/`.
- Use the repository commands `npm test`, `npm run typecheck`, and `npm run build` for final verification.

---

### Task 1: Domain Navigation and Stable Operation Names

**Files:**

- Modify: `src/openapi.ts`
- Create: `test/documentation.test.ts`

**Interfaces:**

- Consumes: `GET /openapi.json`, which returns `openApiDocument`.
- Produces: one declared and assigned domain tag plus one unique `operationId` for every OpenAPI operation.

- [x] **Step 1: Write the failing HTTP regression test**

Create `test/documentation.test.ts` with a Supertest request to `/openapi.json`. Assert that the declared tags are exactly `System`, `Authentication`, `Members`, `Products`, `Variants`, `Warehouses`, `Stock`, `Adjustments`, and `Transfers`; every operation has exactly one declared tag; every operation has a non-empty unique `operationId`; and representative paths map to their intended tags.

- [x] **Step 2: Run the focused test to verify RED**

Run:

```bash
NODE_ENV=test node --env-file-if-exists=.env --import tsx --test --test-concurrency=1 test/documentation.test.ts
```

Expected: FAIL because the current 31 operations have neither assigned tags nor operation IDs.

- [x] **Step 3: Assign tags and operation IDs**

Update every operation in `src/openapi.ts` using these exact mappings:

```text
GET /health                                      System / healthCheck
POST /auth/register                              Authentication / registerOwner
POST /auth/login                                 Authentication / login
GET /auth/me                                     Authentication / getCurrentUser
GET /members                                     Members / listMembers
POST /members                                    Members / createMember
PATCH /members/{membershipId}                    Members / updateMember
DELETE /members/{membershipId}                   Members / removeMember
GET /products                                    Products / listProducts
POST /products                                   Products / createProduct
GET /products/{productId}                        Products / getProduct
PATCH /products/{productId}                      Products / updateProduct
DELETE /products/{productId}                     Products / archiveProduct
GET /products/{productId}/variants               Variants / listVariants
POST /products/{productId}/variants              Variants / createVariant
GET /products/{productId}/variants/{variantId}   Variants / getVariant
PATCH /products/{productId}/variants/{variantId} Variants / updateVariant
DELETE /products/{productId}/variants/{variantId} Variants / archiveVariant
GET /warehouses                                  Warehouses / listWarehouses
POST /warehouses                                 Warehouses / createWarehouse
GET /warehouses/{warehouseId}                    Warehouses / getWarehouse
PATCH /warehouses/{warehouseId}                  Warehouses / updateWarehouse
DELETE /warehouses/{warehouseId}                 Warehouses / archiveWarehouse
GET /inventory                                   Stock / listStockLevels
GET /inventory/summary                           Stock / summarizeStock
GET /inventory/adjustments                       Adjustments / listAdjustments
POST /inventory/adjustments                      Adjustments / createAdjustment
GET /inventory/adjustments/{adjustmentId}        Adjustments / getAdjustment
GET /inventory/transfers                         Transfers / listTransfers
POST /inventory/transfers                        Transfers / createTransfer
GET /inventory/transfers/{transferId}            Transfers / getTransfer
```

- [x] **Step 4: Run the focused test to verify GREEN**

Run the focused test from Step 2. Expected: PASS with no operation left in Swagger's `default` group.

- [x] **Step 5: Save a review checkpoint**

Review `git diff -- src/openapi.ts test/documentation.test.ts` and confirm only documentation behavior changed. Commit only when explicitly authorized by the repository owner.

### Task 2: Accurate Inputs and Validation Constraints

**Files:**

- Modify: `src/openapi.ts`
- Modify: `test/documentation.test.ts`

**Interfaces:**

- Consumes: validation rules from `src/validation/auth.ts`, `member.ts`, `catalog.ts`, `inventory.ts`, and `variant.ts`.
- Produces: OpenAPI request schemas and reusable parameters matching the accepted HTTP inputs.

- [x] **Step 1: Add one failing HTTP contract test**

Assert through `/openapi.json` that all 12 POST/PATCH operations have a required JSON request body; member, product, warehouse, stock, adjustment, and transfer list operations expose `page` and `limit`; inventory filters expose their required/optional UUID parameters; path IDs use UUID format; adjustment and transfer creation require `Idempotency-Key`; and authenticated operations retain bearer security. Do not add pagination to variant listing because its controller does not accept it.

- [x] **Step 2: Run the focused test to verify RED**

Run the focused documentation test. Expected: FAIL on the first currently undocumented request body or query parameter.

- [x] **Step 3: Add reusable input components**

Define schemas for `RegisterRequest`, `LoginRequest`, `CreateMemberRequest`, `UpdateMemberRequest`, `VariantAttributeRule`, `VariantSchema`, `CreateProductRequest`, `UpdateProductRequest`, `CreateVariantRequest`, `UpdateVariantRequest`, `CreateWarehouseRequest`, `UpdateWarehouseRequest`, `CreateAdjustmentRequest`, and `CreateTransferRequest`. Match required fields, length bounds, integer bounds, UUID formats, enums, nullable reasons, dynamic variant attributes, optimistic-lock `version`, and non-zero adjustment delta to Joi.

- [x] **Step 4: Wire bodies and reusable parameters to operations**

Attach the exact request schema to every POST/PATCH operation. Add reusable `Page`, `Limit`, `VariantIdFilter`, `WarehouseIdFilter`, and existing path/idempotency parameters to their matching operations.

- [x] **Step 5: Run the focused test to verify GREEN**

Run the focused documentation test. Expected: PASS for request bodies, parameters, validation constraints, and bearer security.

- [x] **Step 6: Save a review checkpoint**

Compare every documented input against its Joi validator and review the diff. Commit only when explicitly authorized by the repository owner.

### Task 3: Response Envelopes, Errors, and Useful Examples

**Files:**

- Modify: `src/openapi.ts`
- Modify: `test/documentation.test.ts`
- Modify: `test/inventory-completion.test.ts`

**Interfaces:**

- Consumes: `sendSuccess` and `sendError` response shapes plus controller status codes.
- Produces: reusable success, pagination, error, and domain response schemas referenced by all operations.

- [ ] **Step 1: Add one failing HTTP response-contract test**

Assert through `/openapi.json` that every non-204 success response has `application/json` content with a schema; 204 responses have no content; validation errors reference a shared error schema; authenticated operations document 401 and 403 where applicable; resource operations document 404; conflict-prone mutations document 409; and rate-limited operations document 429.

- [ ] **Step 2: Run the focused test to verify RED**

Run the focused documentation test. Expected: FAIL because all current responses contain descriptions only.

- [ ] **Step 3: Add reusable response and domain schemas**

Define `SuccessEnvelope`, `PaginatedSuccessEnvelope`, `Pagination`, `Error`, `User`, `Membership`, `Product`, `Variant`, `Warehouse`, `StockLevel`, `StockSummary`, `Adjustment`, and `Transfer`. Use `allOf` or operation-specific envelopes where the `data` shape differs, and include concise request/response examples for registration, product variants, stock adjustment, and stock transfer.

- [ ] **Step 4: Wire status-specific responses**

Attach schemas to all 200/201 responses, leave all 204 responses bodyless, and add reusable 400, 401, 403, 404, 409, and 429 error responses only where the runtime can return them.

- [ ] **Step 5: Run focused and full verification**

Run:

```bash
NODE_ENV=test node --env-file-if-exists=.env --import tsx --test --test-concurrency=1 test/documentation.test.ts
npm test
npm run typecheck
npm run build
```

Expected: all commands PASS.

- [ ] **Step 6: Verify Swagger UI manually**

Start the API with `npm run dev`, open `/docs`, confirm the nine groups render without `default`, expand representative operations, and confirm schemas/examples appear and protected endpoints show bearer authorization.

- [ ] **Step 7: Complete correctness and simplicity review**

Compare the OpenAPI document against every route and Joi validator, confirm no runtime code changed, remove duplicated schema fragments that have an existing reusable component, and commit only when explicitly authorized by the repository owner.
