import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import { prisma } from "../src/application/database";
import { createApp } from "../src/app";
import { resetTestDatabase } from "./support/database";
import { registerTenant, tenantHeaders } from "./support/http";
import type { TenantContext } from "./support/http";

const app = createApp();

before(() => prisma.$connect());
beforeEach(() => resetTestDatabase());
after(() => prisma.$disconnect());

async function createCatalog(tenant: TenantContext) {
  const product = (
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        name: "Phone",
        sku: "PHONE",
        variantSchema: {
          color: { type: "string", required: true, values: ["black", "white"] },
        },
      })
      .expect(201)
  ).body.data;
  const variant = (
    await request(app)
      .post(`/products/${product.id}/variants`)
      .set(tenantHeaders(tenant))
      .send({ sku: "PHONE-BLACK", attributes: { color: "black" } })
      .expect(201)
  ).body.data;
  return { product, variant };
}

test("owner manages ADMIN members without exposing password data", async () => {
  const tenant = await registerTenant(app, "Members");
  await request(app)
    .post("/members")
    .set(tenantHeaders(tenant))
    .send({
      name: "Weak Member",
      email: "weak-member@example.com",
      password: "lowercase-password!",
      role: "ADMIN",
    })
    .expect(400);

  const created = await request(app)
    .post("/members")
    .set(tenantHeaders(tenant))
    .send({
      name: "Sari",
      email: "SARI@EXAMPLE.COM",
      password: "Temporary-password-123",
      role: "ADMIN",
    })
    .expect(201);
  assert.equal(created.body.data.role, "ADMIN");
  assert.equal("passwordHash" in created.body.data.user, false);

  await request(app)
    .post("/members")
    .set(tenantHeaders(tenant))
    .send({
      name: "Duplicate Sari",
      email: "sari@example.com",
      password: "Temporary-password-123",
      role: "ADMIN",
    })
    .expect(409);

  const adminLogin = (
    await request(app)
      .post("/auth/login")
      .send({ email: "sari@example.com", password: "Temporary-password-123" })
      .expect(200)
  ).body.data;
  await request(app)
    .post("/members")
    .set("authorization", `Bearer ${adminLogin.accessToken}`)
    .send({
      name: "No",
      email: "no@example.com",
      password: "Temporary-password-123",
      role: "ADMIN",
    })
    .expect(403);

  const listed = await request(app)
    .get("/members")
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.equal(listed.body.data.length, 2);
  await request(app)
    .delete(`/members/${created.body.data.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  await request(app)
    .get("/auth/me")
    .set("authorization", `Bearer ${adminLogin.accessToken}`)
    .expect(401);
});

test("product and variant CRUD validates schema compatibility and archives safely", async () => {
  const tenant = await registerTenant(app, "Catalog");
  const { product, variant } = await createCatalog(tenant);

  await request(app)
    .get(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .expect(200);
  const updated = await request(app)
    .patch(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .send({ name: "Smart Phone", version: product.version })
    .expect(200);
  assert.equal(updated.body.data.name, "Smart Phone");

  const incompatible = await request(app)
    .patch(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .send({
      variantSchema: {
        color: { type: "string", required: true, values: ["white"] },
      },
      version: updated.body.data.version,
    })
    .expect(409);
  assert.equal(incompatible.body.code, "SCHEMA_INCOMPATIBLE");

  await request(app)
    .patch(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenant))
    .send({ attributes: { color: "white" }, version: variant.version })
    .expect(200);
  await request(app)
    .delete(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  await request(app)
    .get(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(404);
  await request(app)
    .delete(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  await request(app)
    .get(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .expect(404);
});

test("product and variant archives reject stock before succeeding at zero balance", async () => {
  const tenant = await registerTenant(app, "CatalogArchiveStock");
  const { product, variant } = await createCatalog(tenant);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;
  const adjustment = {
    variantId: variant.id,
    warehouseId: warehouse.id,
  };

  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "catalog-archive-opening")
    .send({ ...adjustment, delta: 2 })
    .expect(201);

  const variantConflict = await request(app)
    .delete(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(409);
  assert.equal(variantConflict.body.code, "VARIANT_HAS_STOCK");

  const productConflict = await request(app)
    .delete(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .expect(409);
  assert.equal(productConflict.body.code, "PRODUCT_HAS_STOCK");

  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "catalog-archive-closing")
    .send({ ...adjustment, delta: -2 })
    .expect(201);
  await request(app)
    .delete(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  const variants = await request(app)
    .get(`/products/${product.id}/variants`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(variants.body.data, []);
  await request(app)
    .delete(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(404);
  await request(app)
    .delete(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  const products = await request(app)
    .get("/products")
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(products.body.data, []);
  await request(app)
    .delete(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .expect(404);
});

test("archived product SKUs, variant SKUs, and warehouse codes remain reserved", async () => {
  const tenant = await registerTenant(app, "ArchivedIdentifiers");
  const { product, variant } = await createCatalog(tenant);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;

  await request(app)
    .delete(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);

  const replacementProduct = (
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        name: "Replacement Phone",
        sku: "PHONE-REPLACEMENT",
        variantSchema: {
          color: { type: "string", required: true, values: ["black", "white"] },
        },
      })
      .expect(201)
  ).body.data;
  await request(app)
    .post(`/products/${replacementProduct.id}/variants`)
    .set(tenantHeaders(tenant))
    .send({ sku: variant.sku, attributes: { color: "black" } })
    .expect(409);

  await request(app)
    .delete(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  await request(app)
    .post("/products")
    .set(tenantHeaders(tenant))
    .send({
      name: "Reused Product SKU",
      sku: product.sku,
      variantSchema: {
        color: { type: "string", required: true },
      },
    })
    .expect(409);

  await request(app)
    .delete(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  await request(app)
    .post("/warehouses")
    .set(tenantHeaders(tenant))
    .send({ name: "Replacement Jakarta", code: warehouse.code })
    .expect(409);
});

test("a tenant cannot archive another tenant's catalog or warehouse resources", async () => {
  const tenantA = await registerTenant(app, "ArchiveTenantA");
  const tenantB = await registerTenant(app, "ArchiveTenantB");
  const { product, variant } = await createCatalog(tenantA);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenantA))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;

  await request(app)
    .delete(`/products/${product.id}`)
    .set(tenantHeaders(tenantB))
    .expect(404);
  await request(app)
    .delete(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenantB))
    .expect(404);
  await request(app)
    .delete(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenantB))
    .expect(404);

  await request(app)
    .get(`/products/${product.id}`)
    .set(tenantHeaders(tenantA))
    .expect(200);
  await request(app)
    .get(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenantA))
    .expect(200);
  await request(app)
    .get(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenantA))
    .expect(200);
});

test("warehouse archive is stock-aware and adjustment idempotency prevents duplicates", async () => {
  const tenant = await registerTenant(app, "Inventory");
  const { variant } = await createCatalog(tenant);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;
  const mutation = {
    variantId: variant.id,
    warehouseId: warehouse.id,
    delta: 5,
    reason: "opening",
  };

  const first = await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "opening-1")
    .send(mutation)
    .expect(201);
  const retry = await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "opening-1")
    .send(mutation)
    .expect(201);
  assert.equal(retry.body.data.id, first.body.data.id);
  assert.equal(retry.body.data.stockLevel.quantity, 5);

  const conflict = await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "opening-1")
    .send({ ...mutation, delta: 6 })
    .expect(409);
  assert.equal(conflict.body.code, "IDEMPOTENCY_CONFLICT");
  const archive = await request(app)
    .delete(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenant))
    .expect(409);
  assert.equal(archive.body.code, "WAREHOUSE_HAS_STOCK");
});

test("archived warehouses are hidden from active inventory while history remains readable", async () => {
  const tenant = await registerTenant(app, "ArchivedWarehouseVisibility");
  const { variant } = await createCatalog(tenant);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;
  const activeWarehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Bandung", code: "BDG" })
      .expect(201)
  ).body.data;
  const adjustment = {
    variantId: variant.id,
    warehouseId: warehouse.id,
  };

  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "archive-warehouse-opening")
    .send({ ...adjustment, delta: 3 })
    .expect(201);
  const transfer = (
    await request(app)
      .post("/inventory/transfers")
      .set(tenantHeaders(tenant))
      .set("Idempotency-Key", "archive-warehouse-transfer")
      .send({
        variantId: variant.id,
        sourceWarehouseId: warehouse.id,
        targetWarehouseId: activeWarehouse.id,
        quantity: 3,
      })
      .expect(201)
  ).body.data.transfer;
  await request(app)
    .delete(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);

  await request(app)
    .get(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenant))
    .expect(404);
  await request(app)
    .delete(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenant))
    .expect(404);

  const warehouses = await request(app)
    .get("/warehouses")
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(
    warehouses.body.data.map(({ id }: { id: string }) => id),
    [activeWarehouse.id],
  );
  assert.equal(warehouses.body.pagination.totalItems, 1);

  const inventory = await request(app)
    .get(`/inventory?variantId=${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(
    inventory.body.data.map(
      ({ warehouseId, quantity }: { warehouseId: string; quantity: number }) => ({
        warehouseId,
        quantity,
      }),
    ),
    [{ warehouseId: activeWarehouse.id, quantity: 3 }],
  );
  assert.equal(inventory.body.pagination.totalItems, 1);

  const summary = await request(app)
    .get(`/inventory/summary?variantId=${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(
    summary.body.data.warehouses.map(
      ({ warehouseId, quantity }: { warehouseId: string; quantity: number }) => ({
        warehouseId,
        quantity,
      }),
    ),
    [{ warehouseId: activeWarehouse.id, quantity: 3 }],
  );
  assert.equal(summary.body.data.totalQuantity, 3);
  assert.equal(summary.body.pagination.totalItems, 1);

  const history = await request(app)
    .get(
      `/inventory/adjustments?variantId=${variant.id}&warehouseId=${warehouse.id}`,
    )
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.equal(history.body.data.length, 2);

  const transfers = await request(app)
    .get(`/inventory/transfers?variantId=${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.equal(transfers.body.data.length, 1);
  assert.equal(transfers.body.data[0].id, transfer.id);
  await request(app)
    .get(`/inventory/transfers/${transfer.id}`)
    .set(tenantHeaders(tenant))
    .expect(200);
});

test("stock mutations require an idempotency key and archived ledgers remain readable", async () => {
  const tenant = await registerTenant(app, "History");
  const { product, variant } = await createCatalog(tenant);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;
  const mutation = {
    variantId: variant.id,
    warehouseId: warehouse.id,
    delta: 1,
  };
  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .unset("Idempotency-Key")
    .send(mutation)
    .expect(400);
  const adjustment = (
    await request(app)
      .post("/inventory/adjustments")
      .set(tenantHeaders(tenant))
      .set("Idempotency-Key", "history-1")
      .send(mutation)
      .expect(201)
  ).body.data;
  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "history-2")
    .send({ ...mutation, delta: -1 })
    .expect(201);
  await request(app)
    .delete(`/products/${product.id}/variants/${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  const history = await request(app)
    .get(`/inventory/adjustments?variantId=${variant.id}`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.equal(history.body.data.length, 2);
  await request(app)
    .get(`/inventory/adjustments/${adjustment.id}`)
    .set(tenantHeaders(tenant))
    .expect(200);
});

test("concurrent requests with one idempotency key converge to one adjustment", async () => {
  const tenant = await registerTenant(app, "ConcurrentIdempotency");
  const { variant } = await createCatalog(tenant);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;
  const input = { variantId: variant.id, warehouseId: warehouse.id, delta: 2 };
  const responses = await Promise.all([
    request(app)
      .post("/inventory/adjustments")
      .set(tenantHeaders(tenant))
      .set("Idempotency-Key", "same-concurrent-key")
      .send(input),
    request(app)
      .post("/inventory/adjustments")
      .set(tenantHeaders(tenant))
      .set("Idempotency-Key", "same-concurrent-key")
      .send(input),
  ]);
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [201, 201],
  );
  const stock = await request(app)
    .get(`/inventory?variantId=${variant.id}&warehouseId=${warehouse.id}`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.equal(stock.body.data[0].quantity, 2);
});

test("transfer retries return immutable original balances", async () => {
  const tenant = await registerTenant(app, "TransferRetry");
  const { variant } = await createCatalog(tenant);
  const source = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Source", code: "SRC" })
      .expect(201)
  ).body.data;
  const target = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Target", code: "TGT" })
      .expect(201)
  ).body.data;
  const base = { variantId: variant.id, warehouseId: source.id, delta: 10 };
  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "transfer-base")
    .send(base)
    .expect(201);
  const transferInput = {
    variantId: variant.id,
    sourceWarehouseId: source.id,
    targetWarehouseId: target.id,
    quantity: 4,
  };
  const first = await request(app)
    .post("/inventory/transfers")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "transfer-once")
    .send(transferInput)
    .expect(201);
  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "transfer-later")
    .send({ ...base, delta: 1 })
    .expect(201);
  const retry = await request(app)
    .post("/inventory/transfers")
    .set(tenantHeaders(tenant))
    .set("Idempotency-Key", "transfer-once")
    .send(transferInput)
    .expect(201);
  assert.equal(first.body.data.sourceStock.quantity, 6);
  assert.equal(first.body.data.targetStock.quantity, 4);
  assert.equal(retry.body.data.sourceStock.quantity, 6);
  assert.equal(retry.body.data.targetStock.quantity, 4);
});

test("OpenAPI and Swagger endpoints describe bearer authentication", async () => {
  const spec = await request(app).get("/openapi.json").expect(200);
  assert.equal(spec.body.openapi, "3.1.0");
  assert.equal(
    spec.body.components.securitySchemes.bearerAuth.scheme,
    "bearer",
  );
  assert.ok(spec.body.paths["/inventory/adjustments"]);
  const docs = await request(app).get("/docs").expect(200);
  assert.match(docs.text, /swagger-ui-bundle\.js/);
});
