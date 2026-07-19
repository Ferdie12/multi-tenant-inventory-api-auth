import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import { prisma } from "../src/application/database";
import { createApp } from "../src/app";
import { resetTestDatabase } from "./support/database";
import { registerTenant, tenantHeaders } from "./support/http";
import { clearTestRateLimitKeys } from "./support/redis";
import type { TenantContext } from "./support/http";

const app = createApp();

before(() => prisma.$connect());
beforeEach(async () => {
  await resetTestDatabase();
  await clearTestRateLimitKeys();
});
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

test("warehouse search matches a partial name case-insensitively", async () => {
  const tenant = await registerTenant(app, "Warehouse Search");
  for (const warehouse of [
    { name: "Jakarta Central", code: "JKT-C" },
    { name: "Bandung", code: "BDG" },
  ]) {
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send(warehouse)
      .expect(201);
  }

  const response = await request(app)
    .get("/warehouses?search=KART")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(
    response.body.data.map(({ name }: { name: string }) => name),
    ["Jakarta Central"],
  );
  assert.equal(response.body.pagination.totalItems, 1);
});

test("warehouse search matches a partial code case-insensitively", async () => {
  const tenant = await registerTenant(app, "Warehouse Code Search");
  for (const warehouse of [
    { name: "Jakarta", code: "JKT-CENTRAL" },
    { name: "Bandung", code: "BDG" },
  ]) {
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send(warehouse)
      .expect(201);
  }

  const response = await request(app)
    .get("/warehouses?search=kt-cen")
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.deepEqual(
    response.body.data.map(({ code }: { code: string }) => code),
    ["JKT-CENTRAL"],
  );
  assert.equal(response.body.pagination.totalItems, 1);
});

test("empty warehouse search preserves the unfiltered response", async () => {
  const tenant = await registerTenant(app, "Empty Warehouse Search");
  for (const warehouse of [
    { name: "Jakarta", code: "JKT" },
    { name: "Bandung", code: "BDG" },
  ]) {
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send(warehouse)
      .expect(201);
  }

  const [unfiltered, emptySearch] = await Promise.all([
    request(app).get("/warehouses").set(tenantHeaders(tenant)).expect(200),
    request(app)
      .get("/warehouses?search=%20%20%20")
      .set(tenantHeaders(tenant))
      .expect(200),
  ]);

  assert.deepEqual(emptySearch.body.data, unfiltered.body.data);
  assert.deepEqual(emptySearch.body.pagination, unfiltered.body.pagination);
});

test("warehouse pagination is calculated after search filtering", async () => {
  const tenant = await registerTenant(app, "Paginated Warehouse Search");
  for (const warehouse of [
    { name: "Jakarta Central", code: "JKT-1" },
    { name: "Jakarta East", code: "JKT-2" },
    { name: "Bandung", code: "BDG" },
  ]) {
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send(warehouse)
      .expect(201);
  }

  const response = await request(app)
    .get("/warehouses?page=2&limit=1&search=jakarta")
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

test("warehouse search only returns active warehouses from the authenticated tenant", async () => {
  const tenantA = await registerTenant(app, "Scoped Warehouse Search");
  const tenantB = await registerTenant(app, "Other Warehouse Search");
  const activeWarehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenantA))
      .send({ name: "Jakarta Active", code: "JKT-ACTIVE" })
      .expect(201)
  ).body.data;
  const archivedWarehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenantA))
      .send({ name: "Jakarta Archived", code: "JKT-ARCHIVED" })
      .expect(201)
  ).body.data;
  await request(app)
    .post("/warehouses")
    .set(tenantHeaders(tenantB))
    .send({ name: "Jakarta Other Tenant", code: "JKT-OTHER" })
    .expect(201);
  await request(app)
    .delete(`/warehouses/${archivedWarehouse.id}`)
    .set(tenantHeaders(tenantA))
    .expect(204);

  const response = await request(app)
    .get("/warehouses?search=jakarta")
    .set(tenantHeaders(tenantA))
    .expect(200);

  assert.deepEqual(
    response.body.data.map(({ id }: { id: string }) => id),
    [activeWarehouse.id],
  );
  assert.equal(response.body.pagination.totalItems, 1);
});

test("warehouse search returns empty results with accurate pagination", async () => {
  const tenant = await registerTenant(app, "No Warehouse Matches");
  await request(app)
    .post("/warehouses")
    .set(tenantHeaders(tenant))
    .send({ name: "Jakarta", code: "JKT" })
    .expect(201);

  const response = await request(app)
    .get("/warehouses?search=surabaya")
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

test("warehouse inventory search matches product name and filters totals", async () => {
  const tenant = await registerTenant(app, "Inventory Product Search");
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;

  async function createStockedVariant(
    productName: string,
    productSku: string,
    variantSku: string,
    quantity: number,
  ) {
    const product = (
      await request(app)
        .post("/products")
        .set(tenantHeaders(tenant))
        .send({
          name: productName,
          sku: productSku,
          variantSchema: { size: { type: "string", required: true } },
        })
        .expect(201)
    ).body.data;
    const variant = (
      await request(app)
        .post(`/products/${product.id}/variants`)
        .set(tenantHeaders(tenant))
        .send({ sku: variantSku, attributes: { size: "M" } })
        .expect(201)
    ).body.data;
    await request(app)
      .post("/inventory/adjustments")
      .set(tenantHeaders(tenant))
      .send({ variantId: variant.id, warehouseId: warehouse.id, delta: quantity })
      .expect(201);
    return variant;
  }

  const linenVariant = await createStockedVariant(
    "Premium Linen Shirt",
    "FABRIC-LN-001",
    "LINEN-M",
    5,
  );
  const linenSocksVariant = await createStockedVariant(
    "Linen Socks",
    "SOCKS",
    "SOCKS-M",
    2,
  );
  await createStockedVariant("Denim Jacket", "DENIM", "DENIM-M", 9);

  const response = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?search=MiUm%20LiNeN%20ShIrT`)
    .set(tenantHeaders(tenant))
    .expect(200);

  assert.equal(response.body.data.totalQuantity, 5);
  assert.deepEqual(
    response.body.data.variants.map(
      ({ variant }: { variant: { id: string } }) => variant.id,
    ),
    [linenVariant.id],
  );
  assert.equal(response.body.pagination.totalItems, 1);

  const paginatedResponse = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?page=2&limit=1&search=linen`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.equal(paginatedResponse.body.data.variants.length, 1);
  assert.ok(
    [linenVariant.id, linenSocksVariant.id].includes(
      paginatedResponse.body.data.variants[0].variant.id,
    ),
  );
  assert.equal(paginatedResponse.body.data.totalQuantity, 7);
  assert.deepEqual(paginatedResponse.body.pagination, {
    page: 2,
    limit: 1,
    totalItems: 2,
    totalPages: 2,
    hasNextPage: false,
    hasPreviousPage: true,
  });

  const productSkuResponse = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?search=ln-00`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(
    productSkuResponse.body.data.variants.map(
      ({ variant }: { variant: { id: string } }) => variant.id,
    ),
    [linenVariant.id],
  );

  const variantSkuResponse = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?search=linen-m`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(
    variantSkuResponse.body.data.variants.map(
      ({ variant }: { variant: { id: string } }) => variant.id,
    ),
    [linenVariant.id],
  );

  const unfilteredResponse = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory`)
    .set(tenantHeaders(tenant))
    .expect(200);
  const emptySearchResponse = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?search=%20%20%20`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(emptySearchResponse.body, unfilteredResponse.body);

  const noMatchResponse = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?search=surabaya`)
    .set(tenantHeaders(tenant))
    .expect(200);
  assert.deepEqual(noMatchResponse.body.data.variants, []);
  assert.equal(noMatchResponse.body.data.totalQuantity, 0);
  assert.equal(noMatchResponse.body.pagination.totalItems, 0);
});

test("an ADMIN can search an authorized warehouse inventory", async () => {
  const tenant = await registerTenant(app, "Admin Inventory Search");
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set(tenantHeaders(tenant))
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;
  await request(app)
    .post("/members")
    .set(tenantHeaders(tenant))
    .send({
      name: "Inventory Admin",
      email: "inventory-admin@example.com",
      password: "Temporary-password-123",
      role: "ADMIN",
    })
    .expect(201);
  const login = (
    await request(app)
      .post("/auth/login")
      .send({
        email: "inventory-admin@example.com",
        password: "Temporary-password-123",
      })
      .expect(200)
  ).body.data;

  const response = await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?search=linen`)
    .set("authorization", `Bearer ${login.accessToken}`)
    .expect(200);

  assert.equal(response.body.data.warehouse.id, warehouse.id);
  assert.deepEqual(response.body.data.variants, []);
});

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
    .get(`/warehouses/${warehouse.id}/inventory?search=private`)
    .set(tenantHeaders(tenantB))
    .expect(404);
  await request(app)
    .delete(`/warehouses/${warehouse.id}`)
    .set(tenantHeaders(tenantA))
    .expect(204);
  await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?search=private`)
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
    .get(`/warehouses/${warehouse.id}/inventory?search=shirt`)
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
  await request(app)
    .get(`/warehouses?search=${"x".repeat(201)}`)
    .set(tenantHeaders(tenant))
    .expect(400);
  await request(app)
    .get(`/warehouses/${warehouse.id}/inventory?search=${"x".repeat(201)}`)
    .set(tenantHeaders(tenant))
    .expect(400);
});
