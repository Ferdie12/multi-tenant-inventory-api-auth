import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import { prisma } from "../src/application/database.js";
import { createApp } from "../src/app.js";
import { resetTestDatabase } from "./support/database.js";
import { registerTenant, tenantHeaders } from "./support/http.js";

const app = createApp();

before(() => prisma.$connect());
beforeEach(() => resetTestDatabase());
after(() => prisma.$disconnect());

async function createCatalog(tenant) {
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
  const created = await request(app)
    .post("/members")
    .set(tenantHeaders(tenant))
    .send({
      name: "Sari",
      email: "sari@example.com",
      password: "temporary-password-123",
      role: "ADMIN",
    })
    .expect(201);
  assert.equal(created.body.data.role, "ADMIN");
  assert.equal("passwordHash" in created.body.data.user, false);

  const adminLogin = (
    await request(app)
      .post("/auth/login")
      .send({ email: "sari@example.com", password: "temporary-password-123" })
      .expect(200)
  ).body.data;
  await request(app)
    .post("/members")
    .set("authorization", `Bearer ${adminLogin.accessToken}`)
    .send({
      name: "No",
      email: "no@example.com",
      password: "temporary-password-123",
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

test("OpenAPI and Swagger endpoints describe bearer authentication", async () => {
  const spec = await request(app).get("/openapi.json").expect(200);
  assert.equal(spec.body.openapi, "3.1.0");
  assert.equal(
    spec.body.components.securitySchemes.bearerAuth.scheme,
    "bearer",
  );
  assert.ok(spec.body.paths["/inventory/adjustments"]);
  const docs = await request(app).get("/docs").expect(200);
  assert.match(docs.text, /SwaggerUIBundle/);
});
