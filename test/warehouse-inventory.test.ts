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

async function createWarehouseCatalog(tenant: TenantContext) {
  const product = (
    await request(app)
      .post("/products")
      .set(tenantHeaders(tenant))
      .send({
        name: "T-Shirt",
        sku: "SHIRT",
        variantSchema: {
          size: { type: "string", required: true, values: ["S", "M", "L"] },
        },
      })
      .expect(201)
  ).body.data;

  async function createVariant(sku: string, size: string) {
    return (
      await request(app)
        .post(`/products/${product.id}/variants`)
        .set(tenantHeaders(tenant))
        .send({ sku, attributes: { size } })
        .expect(201)
    ).body.data;
  }

  return {
    product,
    stockedVariant: await createVariant("SHIRT-M", "M"),
    zeroVariant: await createVariant("SHIRT-S", "S"),
    neverStockedVariant: await createVariant("SHIRT-L", "L"),
  };
}

test("warehouse inventory lists registered variants and total quantity across pages", async () => {
  const tenant = await registerTenant(app, "Warehouse View");
  const { product, stockedVariant, zeroVariant, neverStockedVariant } =
    await createWarehouseCatalog(tenant);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;

  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .send({
      variantId: stockedVariant.id,
      warehouseId: warehouse.id,
      delta: 5,
    })
    .expect(201);
  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .send({ variantId: zeroVariant.id, warehouseId: warehouse.id, delta: 2 })
    .expect(201);
  await request(app)
    .post("/inventory/adjustments")
    .set(tenantHeaders(tenant))
    .send({ variantId: zeroVariant.id, warehouseId: warehouse.id, delta: -2 })
    .expect(201);

  const firstPage = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?page=1&limit=1`)
    .set(tenantHeaders(tenant))
    .expect(200);
  const secondPage = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?page=2&limit=1`)
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(firstPage.body.data.warehouse, {
    id: warehouse.id,
    name: "Jakarta",
    code: "JKT",
  });
  assert.equal(firstPage.body.data.totalQuantity, 5);
  assert.equal(firstPage.body.pagination.totalItems, 2);
  assert.equal(firstPage.body.data.variants.length, 1);
  assert.equal(secondPage.body.data.totalQuantity, 5);
  assert.equal(secondPage.body.data.variants.length, 1);

  const combined = [
    ...firstPage.body.data.variants,
    ...secondPage.body.data.variants,
  ];
  assert.deepEqual(
    combined
      .map(
        ({
          variant,
          quantity,
        }: {
          variant: {
            id: string;
            sku: string;
            attributes: Record<string, unknown>;
            product: { id: string; name: string; sku: string };
          };
          quantity: number;
        }) => ({
          variant,
          quantity,
        }),
      )
      .sort((left, right) => left.variant.sku.localeCompare(right.variant.sku)),
    [
      {
        variant: {
          id: stockedVariant.id,
          sku: "SHIRT-M",
          attributes: { size: "M" },
          product: { id: product.id, name: "T-Shirt", sku: "SHIRT" },
        },
        quantity: 5,
      },
      {
        variant: {
          id: zeroVariant.id,
          sku: "SHIRT-S",
          attributes: { size: "S" },
          product: { id: product.id, name: "T-Shirt", sku: "SHIRT" },
        },
        quantity: 0,
      },
    ].sort((left, right) => left.variant.sku.localeCompare(right.variant.sku)),
  );
  assert.ok(
    combined.every(({ updatedAt }: { updatedAt: string }) => updatedAt),
  );
  assert.ok(
    combined.every(
      ({ variant }: { variant: { id: string } }) =>
        variant.id !== neverStockedVariant.id,
    ),
  );
});

test("empty warehouse inventory returns zero totals", async () => {
  const tenant = await registerTenant(app, "Empty Warehouse View");
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Empty", code: "EMPTY" })
      .expect(201)
  ).body.data;

  const response = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory`)
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(response.body.data.variants, []);
  assert.equal(response.body.data.totalQuantity, 0);
  assert.deepEqual(response.body.pagination, {
    page: 1,
    limit: 50,
    totalItems: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  });
});

test("warehouse inventory hides cross-tenant and archived warehouses", async () => {
  const tenantA = await registerTenant(app, "Warehouse Owner");
  const tenantB = await registerTenant(app, "Other Warehouse Owner");
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenantA))
      .send({ name: "Private", code: "PRIVATE" })
      .expect(201)
  ).body.data;

  await request(app)
    .get(`/warehouses/${warehouse.id}/inventory`)
    .set(tenantHeaders(tenantB))
    .expect(404);
  await request(app)
    .delete(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenantA))
    .expect(204);
  await request(app)
    .get(`/warehouses/${warehouse.id}/inventory`)
    .set(tenantHeaders(tenantA))
    .expect(404);
});

test("warehouse inventory excludes archived variants and products", async () => {
  const tenant = await registerTenant(app, "Archived Warehouse Catalog");
  const { product, stockedVariant, zeroVariant } =
    await createWarehouseCatalog(tenant);
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;

  for (const variant of [stockedVariant, zeroVariant]) {
    await request(app)
      .post("/inventory/adjustments")
      .set(tenantHeaders(tenant))
      .send({ variantId: variant.id, warehouseId: warehouse.id, delta: 1 })
      .expect(201);
    await request(app)
      .post("/inventory/adjustments")
      .set(tenantHeaders(tenant))
      .send({ variantId: variant.id, warehouseId: warehouse.id, delta: -1 })
      .expect(201);
  }

  await request(app)
    .delete(`/products/${product.id}/variants/${stockedVariant.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);
  await request(app)
    .delete(`/products/${product.id}`)
    .set(tenantHeaders(tenant))
    .expect(204);

  const response = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(response.body.data.variants, []);
  assert.equal(response.body.data.totalQuantity, 0);
  assert.equal(response.body.pagination.totalItems, 0);
});

test("warehouse inventory validates its path and pagination", async () => {
  const tenant = await registerTenant(app, "Warehouse Validation");
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;

  await request(app)
    .get("/warehouses/not-a-uuid/inventory")
    .set(tenantHeaders(tenant))
    .expect(400);
  await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?page=0`)
    .set(tenantHeaders(tenant))
    .expect(400);
  await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?limit=101`)
    .set(tenantHeaders(tenant))
    .expect(400);
});
