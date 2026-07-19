import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import { prisma } from "../src/application/database";
import { createApp } from "../src/app";
import { resetTestDatabase } from "./support/database";
import { registerTenant, tenantHeaders } from "./support/http";
import { clearTestRateLimitKeys } from "./support/redis";

const app = createApp();

before(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await resetTestDatabase();
  await clearTestRateLimitKeys();
});

after(async () => {
  await prisma.$disconnect();
});

test("product search matches a partial name case-insensitively", async () => {
  const tenant = await registerTenant(app, "Product Search");
  for (const product of [
    { name: "Premium Linen Shirt", sku: "LINEN-SHIRT" },
    { name: "Denim Jacket", sku: "DENIM-JACKET" },
  ]) {
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        ...product,
        variantSchema: { size: { type: "string" } },
      })
      .expect(201);
  }

  const response = await request(app)
    .get("/products?search=MiUm%20LiNeN")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(
    response.body.data.map(({ name }: { name: string }) => name),
    ["Premium Linen Shirt"],
  );
  assert.equal(response.body.pagination.totalItems, 1);
});

test("product search matches a partial product SKU case-insensitively", async () => {
  const tenant = await registerTenant(app, "Product SKU Search");
  for (const product of [
    { name: "Linen Shirt", sku: "APP-LINEN-01" },
    { name: "Linen Pants", sku: "APP-COTTON-02" },
  ]) {
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        ...product,
        variantSchema: { size: { type: "string" } },
      })
      .expect(201);
  }

  const response = await request(app)
    .get("/products?search=linen-0")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(
    response.body.data.map(({ sku }: { sku: string }) => sku),
    ["APP-LINEN-01"],
  );
});

test("product search matches an active variant SKU and keeps all active variants", async () => {
  const tenant = await registerTenant(app, "Variant SKU Search");
  const matchedProduct = (
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        name: "Linen Shirt",
        sku: "SHIRT",
        variantSchema: { size: { type: "string", required: true } },
      })
      .expect(201)
  ).body.data;
  const otherProduct = (
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        name: "Denim Jacket",
        sku: "JACKET",
        variantSchema: { size: { type: "string", required: true } },
      })
      .expect(201)
  ).body.data;
  for (const variant of [
    { productId: matchedProduct.id, sku: "LINEN-SMALL", size: "S" },
    { productId: matchedProduct.id, sku: "LINEN-LARGE", size: "L" },
    { productId: otherProduct.id, sku: "DENIM-SMALL", size: "S" },
  ]) {
    await request(app)
      .post(`/products/${variant.productId}/variants`)
      .set(tenantHeaders(tenant))
      .send({ sku: variant.sku, attributes: { size: variant.size } })
      .expect(201);
  }

  const response = await request(app)
    .get("/products?search=linen-small")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(
    response.body.data.map(({ id }: { id: string }) => id),
    [matchedProduct.id],
  );
  assert.deepEqual(
    response.body.data[0].variants
      .map(({ sku }: { sku: string }) => sku)
      .sort(),
    ["LINEN-LARGE", "LINEN-SMALL"],
  );
});

test("product search excludes archived and cross-tenant variant matches", async () => {
  const tenantA = await registerTenant(app, "Scoped Product Search");
  const tenantB = await registerTenant(app, "Other Product Search");
  async function createProduct(tenant: typeof tenantA, name: string, sku: string) {
    return (
      await request(app)
        .post("/products")
        .set(tenantHeaders(tenant))
        .send({
          name,
          sku,
          variantSchema: { size: { type: "string", required: true } },
        })
        .expect(201)
    ).body.data;
  }

  const activeProduct = await createProduct(tenantA, "Active", "ACTIVE");
  const archivedVariantProduct = await createProduct(
    tenantA,
    "Archived Variant Parent",
    "ARCHIVED-VARIANT-PARENT",
  );
  const archivedProduct = await createProduct(
    tenantA,
    "Needle Archived Product",
    "ARCHIVED-PRODUCT",
  );
  const otherTenantProduct = await createProduct(
    tenantB,
    "Needle Other Tenant",
    "OTHER-TENANT",
  );

  async function createVariant(
    tenant: typeof tenantA,
    productId: string,
    sku: string,
  ) {
    return (
      await request(app)
        .post(`/products/${productId}/variants`)
        .set(tenantHeaders(tenant))
        .send({ sku, attributes: { size: "M" } })
        .expect(201)
    ).body.data;
  }
  await createVariant(tenantA, activeProduct.id, "NEEDLE-ACTIVE");
  const archivedVariant = await createVariant(
    tenantA,
    archivedVariantProduct.id,
    "NEEDLE-ARCHIVED",
  );
  await createVariant(tenantB, otherTenantProduct.id, "NEEDLE-OTHER");
  await request(app)
    .delete(
      `/products/${archivedVariantProduct.id}/variants/${archivedVariant.id}`,
    )
    .set(tenantHeaders(tenantA))
    .expect(204);
  await request(app)
    .delete(`/products/${archivedProduct.id}`)
    .set(tenantHeaders(tenantA))
    .expect(204);

  const response = await request(app)
    .get("/products?search=needle")
    .set(tenantHeaders(tenantA))
    .expect(200);

  assert.deepEqual(
    response.body.data.map(({ id }: { id: string }) => id),
    [activeProduct.id],
  );
  assert.equal(response.body.pagination.totalItems, 1);
});

test("empty product search preserves the unfiltered response", async () => {
  const tenant = await registerTenant(app, "Empty Product Search");
  for (const sku of ["ONE", "TWO"]) {
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        name: sku,
        sku,
        variantSchema: { size: { type: "string" } },
      })
      .expect(201);
  }

  const unfiltered = await request(app)
    .get("/products")
    .set(tenantHeaders(tenant))
    .expect(200);
  const emptySearch = await request(app)
    .get("/products?search=%20%20%20")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(emptySearch.body.data, unfiltered.body.data);
  assert.deepEqual(emptySearch.body.pagination, unfiltered.body.pagination);
});

test("product pagination is calculated after search filtering", async () => {
  const tenant = await registerTenant(app, "Paginated Product Search");
  for (const product of [
    { name: "Linen Shirt", sku: "LINEN-1" },
    { name: "Linen Pants", sku: "LINEN-2" },
    { name: "Denim Jacket", sku: "DENIM-1" },
  ]) {
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        ...product,
        variantSchema: { size: { type: "string" } },
      })
      .expect(201);
  }

  const response = await request(app)
    .get("/products?page=2&limit=1&search=linen")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.equal(response.body.data.length, 1);
  assert.deepEqual(response.body.pagination, {
    page: 2,
    limit: 1,
    totalItems: 2,
    totalPages: 2,
    hasNextPage: false,
    hasPreviousPage: true,
  });
});

test("product search returns empty results with accurate pagination", async () => {
  const tenant = await registerTenant(app, "No Product Matches");
  await request(app)
    .post("/products")
    .set(tenantHeaders(tenant))
    .send({
      name: "Linen Shirt",
      sku: "LINEN",
      variantSchema: { size: { type: "string" } },
    })
    .expect(201);

  const response = await request(app)
    .get("/products?search=denim")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(response.body.data, []);
  assert.deepEqual(response.body.pagination, {
    page: 1,
    limit: 50,
    totalItems: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  });
});

test("a tenant creates a product with a dynamic variant schema", async () => {
  const tenant = await registerTenant(app, "Acme");

  const response = await request(app)
    .post("/products")
    .set(tenantHeaders(tenant))
    .send({
      name: "T-Shirt",
      sku: "SHIRT",
      variantSchema: {
        color: { type: "string", required: true, values: ["black", "white"] },
        size: { type: "string", required: true, values: ["S", "M", "L"] }
      }
    })
    .expect(201);

  assert.equal(response.body.status, "ok");
  assert.equal(response.body.data.name, "T-Shirt");
  assert.equal(response.body.data.sku, "SHIRT");
  assert.deepEqual(response.body.data.variantSchema.color.values, ["black", "white"]);
});

test("a variant is rejected when its attributes do not match the product schema", async () => {
  const tenant = await registerTenant(app, "Acme");
  const product = (await request(app)
    .post("/products")
    .set(tenantHeaders(tenant))
    .send({
      name: "Phone",
      sku: "PHONE",
      variantSchema: {
        color: { type: "string", required: true, values: ["black", "white"] },
        storage: { type: "number", required: true, min: 128, max: 512 },
        refurbished: { type: "boolean" }
      }
    })).body.data;

  const response = await request(app)
    .post(`/products/${product.id}/variants`)
    .set(tenantHeaders(tenant))
    .send({
      sku: "PHONE-BAD",
      attributes: { color: "blue", storage: 64, extra: "not allowed" }
    })
    .expect(400);

  assert.equal(response.body.message, "Variant attributes do not match product schema");
  assert.ok(response.body.errors.length >= 3);
});

test("product and SKU data is isolated by tenant", async () => {
  const tenantA = await registerTenant(app, "A");
  const tenantB = await registerTenant(app, "B");
  const product = {
    name: "Shared SKU",
    sku: "SAME-SKU",
    variantSchema: { color: { type: "string", required: true } }
  };

  const productA = (await request(app)
    .post("/products")
    .set(tenantHeaders(tenantA))
    .send(product)
    .expect(201)).body.data;
  await request(app).post("/products").set(tenantHeaders(tenantB)).send(product).expect(201);

  const variant = await request(app)
    .post(`/products/${productA.id}/variants`)
    .set(tenantHeaders(tenantA))
    .send({ sku: "SAME-VARIANT-SKU", attributes: { color: "red" } })
    .expect(201);

  const response = await request(app)
    .get("/products")
    .set(tenantHeaders(tenantA))
    .expect(200);

  assert.equal(response.body.data.length, 1);
  assert.equal(response.body.data[0].tenantId, tenantA.id);
  assert.equal(response.body.data[0].variants[0].id, variant.body.data.id);
});

test("duplicate product SKUs within one tenant return a conflict", async () => {
  const tenant = await registerTenant(app, "Acme");
  const product = {
    name: "T-Shirt",
    sku: "SHIRT",
    variantSchema: { size: { type: "string", required: true } }
  };

  await request(app).post("/products").set(tenantHeaders(tenant)).send(product).expect(201);
  const response = await request(app)
    .post("/products")
    .set(tenantHeaders(tenant))
    .send(product)
    .expect(409);

  assert.equal(response.body.message, "A resource with that SKU or code already exists");
});

test("a malformed product ID is rejected before querying PostgreSQL", async () => {
  const tenant = await registerTenant(app, "Acme");
  const response = await request(app)
    .post("/products/not-a-uuid/variants")
    .set(tenantHeaders(tenant))
    .send({ sku: "VARIANT", attributes: { color: "red" } })
    .expect(400);

  assert.equal(response.body.message, "Request validation failed");
});

test("unknown dynamic schema rules are rejected instead of silently ignored", async () => {
  const tenant = await registerTenant(app, "Acme");
  const response = await request(app)
    .post("/products")
    .set(tenantHeaders(tenant))
    .send({
      name: "T-Shirt",
      sku: "SHIRT",
      variantSchema: {
        color: { type: "string", required: true, enum: ["red", "blue"] }
      }
    })
    .expect(400);

  assert.ok(response.body.errors.some((detail: string) => detail.includes("enum")));
});

test("a numeric variant rule cannot define min greater than max", async () => {
  const tenant = await registerTenant(app, "Acme");
  const response = await request(app)
    .post("/products")
    .set(tenantHeaders(tenant))
    .send({
      name: "Phone",
      sku: "PHONE",
      variantSchema: {
        storage: { type: "number", min: 512, max: 128 }
      }
    })
    .expect(400);

  assert.equal(response.body.message, "Request validation failed");
});

test("product listing returns backward-compatible data and pagination metadata", async () => {
  const tenant = await registerTenant(app, "Acme");
  for (const sku of ["ONE", "TWO", "THREE"]) {
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        name: sku,
        sku,
        variantSchema: { size: { type: "string" } }
      })
      .expect(201);
  }

  const response = await request(app)
    .get("/products?page=2&limit=1")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.equal(response.body.data.length, 1);
  assert.deepEqual(response.body.pagination, {
    page: 2,
    limit: 1,
    totalItems: 3,
    totalPages: 3,
    hasNextPage: true,
    hasPreviousPage: true
  });
});

test("product pagination rejects limits above the safe maximum", async () => {
  const tenant = await registerTenant(app, "Acme");
  const response = await request(app)
    .get("/products?limit=101")
    .set(tenantHeaders(tenant))
    .expect(400);

  assert.equal(response.body.message, "Request validation failed");
});

test("product search rejects values above the safe maximum", async () => {
  const tenant = await registerTenant(app, "Product Search Validation");
  const response = await request(app)
    .get(`/products?search=${"x".repeat(201)}`)
    .set(tenantHeaders(tenant))
    .expect(400);

  assert.equal(response.body.message, "Request validation failed");
});

test("tenants can only be created through user registration", async () => {
  const response = await request(app)
    .post("/tenants")
    .send({ name: "Orphan Tenant" })
    .expect(404);

  assert.equal(response.body.message, "Route not found");
});
