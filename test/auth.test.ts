import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { promisify } from "node:util";
import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
} from "node:crypto";
import request from "supertest";

import { prisma } from "../src/application/database";
import { closeRedis } from "../src/application/redis";
import { createApp } from "../src/app";
import { createAuthRouter } from "../src/routes/auth";
import { authTokenSecret } from "../src/security/access-token";
import { resetTestDatabase } from "./support/database";
import { clearTestRateLimitKeys } from "./support/redis";

const app = createApp();
const scrypt = promisify(scryptCallback);

before(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await resetTestDatabase();
  await clearTestRateLimitKeys();
});

after(async () => {
  await clearTestRateLimitKeys();
  await closeRedis();
  await prisma.$disconnect();
});

test("registration creates an owner user and returns a bearer token", async () => {
  const response = await request(app)
    .post("/auth/register")
    .send({
      tenantName: "Acme Store",
      name: "Owner",
      email: "OWNER@EXAMPLE.COM",
      password: "Correct horse battery staple!",
    })
    .expect(201);

  assert.equal(response.body.data.user.email, "owner@example.com");
  assert.equal(response.body.data.membership.role, "OWNER");
  assert.equal(response.body.data.tenant.name, "Acme Store");
  assert.equal("apiKeyHash" in response.body.data.tenant, false);
  assert.equal(response.body.data.tokenType, "Bearer");
  assert.ok(response.body.data.accessToken);
  assert.equal("password" in response.body.data.user, false);
  assert.equal("passwordHash" in response.body.data.user, false);
});

test("registration limiter counts successful requests", async () => {
  const limitedApp = createApp({
    authRouter: createAuthRouter({
      registration: { limit: 1, scope: "registration-success-test" },
    }),
  });
  const payload = {
    tenantName: "Limited Store",
    name: "Owner",
    email: "limited@example.com",
    password: "Correct horse battery staple!",
  };

  await request(limitedApp).post("/auth/register").send(payload).expect(201);
  const response = await request(limitedApp)
    .post("/auth/register")
    .send({ ...payload, email: "limited-second@example.com" })
    .expect(429);

  assert.deepEqual(response.body, {
    status: "error",
    message: "Too many requests",
  });
});

test("registration enforces the new password policy using Unicode code points", async () => {
  const invalidPasswords = [
    "Passwor!",
    "lowercase-password!",
    "UppercasePassword",
    "Password!\nValue",
  ];

  for (const [index, password] of invalidPasswords.entries()) {
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: `Invalid Password Store ${index}`,
        name: "Owner",
        email: `invalid-password-${index}@example.com`,
        password,
      })
      .expect(400);
  }

  for (const [index, password] of ["Password!", "Épassword!"].entries()) {
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: `Valid Password Store ${index}`,
        name: "Owner",
        email: `valid-password-${index}@example.com`,
        password,
      })
      .expect(201);
  }
});

test("registered user can log in with only email and password", async () => {
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Acme Store",
        name: "Owner",
        email: "owner@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;

  const response = await request(app)
    .post("/auth/login")
    .send({
      email: "owner@example.com",
      password: "Correct horse battery staple!",
    })
    .expect(200);

  assert.equal(response.body.data.user.id, registration.user.id);
  assert.equal(response.body.data.tenant.id, registration.tenant.id);
  assert.equal(response.body.data.membership.role, "OWNER");
  assert.ok(response.body.data.accessToken);
});

test("only the newest login session remains active", async () => {
  const input = {
    tenantName: "Single Session Store",
    name: "Owner",
    email: "single-session@example.com",
    password: "Correct horse battery staple!",
  };
  const registration = (
    await request(app).post("/auth/register").send(input).expect(201)
  ).body.data;
  const credentials = { email: input.email, password: input.password };
  const firstLogin = (
    await request(app).post("/auth/login").send(credentials).expect(200)
  ).body.data;
  const secondLogin = (
    await request(app).post("/auth/login").send(credentials).expect(200)
  ).body.data;

  for (const accessToken of [
    registration.accessToken,
    firstLogin.accessToken,
  ]) {
    const replaced = await request(app)
      .get("/auth/me")
      .set("authorization", `Bearer ${accessToken}`)
      .expect(401);
    assert.equal(replaced.body.code, "SESSION_REPLACED");
  }

  await request(app)
    .get("/auth/me")
    .set("authorization", `Bearer ${secondLogin.accessToken}`)
    .expect(200);
});

test("tokens issued without a session generation are rejected through HTTP", async () => {
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Legacy Token Store",
        name: "Owner",
        email: "legacy-token@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;
  const [encodedHeader, encodedPayload] = registration.accessToken.split(".");
  const payload = JSON.parse(
    Buffer.from(encodedPayload, "base64url").toString(),
  ) as Record<string, unknown>;
  delete payload.sessionGeneration;
  const legacyPayload = Buffer.from(JSON.stringify(payload)).toString(
    "base64url",
  );
  const unsignedToken = `${encodedHeader}.${legacyPayload}`;
  const signature = createHmac("sha256", authTokenSecret())
    .update(unsignedToken)
    .digest("base64url");

  const response = await request(app)
    .get("/auth/me")
    .set("authorization", `Bearer ${unsignedToken}.${signature}`)
    .expect(401);
  assert.equal(response.body.code, "SESSION_REPLACED");
});

test("concurrent logins leave exactly one active session", async () => {
  const input = {
    tenantName: "Concurrent Login Store",
    name: "Owner",
    email: "concurrent-login@example.com",
    password: "Correct horse battery staple!",
  };
  await request(app).post("/auth/register").send(input).expect(201);
  const credentials = { email: input.email, password: input.password };

  const logins = await Promise.all([
    request(app).post("/auth/login").send(credentials),
    request(app).post("/auth/login").send(credentials),
  ]);
  assert.deepEqual(
    logins.map(({ status }) => status),
    [200, 200],
  );

  const probes = await Promise.all(
    logins.map(({ body }) =>
      request(app)
        .get("/auth/me")
        .set("authorization", `Bearer ${body.data.accessToken}`),
    ),
  );
  assert.deepEqual(probes.map(({ status }) => status).sort(), [200, 401]);
  assert.equal(
    probes.find(({ status }) => status === 401)?.body.code,
    "SESSION_REPLACED",
  );
});

test("database prevents one user from belonging to a second tenant", async () => {
  const firstRegistration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Acme Store",
        name: "Owner",
        email: "owner@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;

  const secondRegistration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Second Store",
        name: "Second Owner",
        email: "second-owner@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;

  await assert.rejects(
    prisma.tenantMembership.create({
      data: {
        userId: firstRegistration.user.id,
        tenantId: secondRegistration.tenant.id,
        role: "ADMIN",
      },
    }),
    (error) => (error as { code?: string }).code === "P2002",
  );
});

test("authenticated user can inspect the active tenant membership", async () => {
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Acme Store",
        name: "Owner",
        email: "owner@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;

  const response = await request(app)
    .get("/auth/me")
    .set("authorization", `Bearer ${registration.accessToken}`)
    .expect(200);

  assert.deepEqual(response.body.data, {
    user: registration.user,
    tenant: registration.tenant,
    membership: registration.membership,
  });
});

test("login rejects an incorrect password without revealing account details", async () => {
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Acme Store",
        name: "Owner",
        email: "owner@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;

  const response = await request(app)
    .post("/auth/login")
    .send({
      email: "owner@example.com",
      password: "incorrect password value",
    })
    .expect(401);

  assert.equal(response.body.message, "Invalid email or password");
});

test("successful login rehashes a legacy password to the versioned format", async () => {
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Legacy Store",
        name: "Legacy Owner",
        email: "legacy@example.com",
        password: "Modern-password!",
      })
      .expect(201)
  ).body.data;
  const legacyPassword = "legacy password without rules";
  const salt = randomBytes(16);
  const digest = (await scrypt(legacyPassword, salt, 64)) as Buffer;
  await prisma.user.update({
    where: { id: registration.user.id },
    data: {
      passwordHash: `scrypt$${salt.toString("base64url")}$${digest.toString("base64url")}`,
    },
  });

  await request(app)
    .post("/auth/login")
    .send({ email: "legacy@example.com", password: legacyPassword })
    .expect(200);

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: registration.user.id },
    select: { passwordHash: true },
  });
  assert.match(user.passwordHash, /^scrypt\$v2\$32768\$8\$3\$/);
});

test("registration rejects an email that is already registered", async () => {
  const input = {
    tenantName: "Acme Store",
    name: "Owner",
    email: "owner@example.com",
    password: "Correct horse battery staple!",
  };
  await request(app).post("/auth/register").send(input).expect(201);
  const response = await request(app)
    .post("/auth/register")
    .send({ ...input, tenantName: "Another Store" })
    .expect(409);

  assert.equal(response.body.message, "Email is already registered");
});

test("removing a tenant membership revokes an existing access token", async () => {
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Acme Store",
        name: "Owner",
        email: "owner@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;

  await prisma.tenantMembership.delete({
    where: { id: registration.membership.id },
  });
  const response = await request(app)
    .get("/auth/me")
    .set("authorization", `Bearer ${registration.accessToken}`)
    .expect(401);

  assert.equal(
    response.body.message,
    "Access token membership is no longer active",
  );
});

test("bearer-authenticated user can access tenant-owned catalog routes", async () => {
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Acme Store",
        name: "Owner",
        email: "owner@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;
  const authorization = `Bearer ${registration.accessToken}`;

  await request(app)
    .post("/products")
    .set("authorization", authorization)
    .send({
      name: "T-Shirt",
      sku: "SHIRT",
      variantSchema: { size: { type: "string", required: true } },
    })
    .expect(201);
  const response = await request(app)
    .get("/products")
    .set("authorization", authorization)
    .expect(200);

  assert.equal(response.body.data.length, 1);
  assert.equal(response.body.data[0].tenantId, registration.tenant.id);
});

test("bearer authentication preserves tenant isolation", async () => {
  async function registerUser(tenantName: string, email: string) {
    return (
      await request(app)
        .post("/auth/register")
        .send({
          tenantName,
          name: "Owner",
          email,
          password: "Correct horse battery staple!",
        })
        .expect(201)
    ).body.data;
  }

  const tenantA = await registerUser("Store A", "a@example.com");
  const tenantB = await registerUser("Store B", "b@example.com");
  const product = (
    await request(app)
      .post("/products")
      .set("authorization", `Bearer ${tenantA.accessToken}`)
      .send({
        name: "Private Product",
        sku: "PRIVATE",
        variantSchema: { size: { type: "string" } },
      })
      .expect(201)
  ).body.data;

  await request(app)
    .post(`/products/${product.id}/variants`)
    .set("authorization", `Bearer ${tenantB.accessToken}`)
    .send({ sku: "FORBIDDEN", attributes: { size: "M" } })
    .expect(404);
  const response = await request(app)
    .get("/products")
    .set("authorization", `Bearer ${tenantB.accessToken}`)
    .expect(200);
  assert.deepEqual(response.body.data, []);
});

test("protected routes reject a tampered bearer token", async () => {
  const response = await request(app)
    .get("/products")
    .set("authorization", "Bearer header.payload.invalid-signature")
    .expect(401);

  assert.equal(response.body.message, "Invalid or expired access token");
});

test("bearer-authenticated inventory adjustments record the acting user", async () => {
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: "Acme Store",
        name: "Owner",
        email: "owner@example.com",
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;
  const authorization = `Bearer ${registration.accessToken}`;
  const product = (
    await request(app)
      .post("/products")
      .set("authorization", authorization)
      .send({
        name: "T-Shirt",
        sku: "SHIRT",
        variantSchema: { size: { type: "string", required: true } },
      })
      .expect(201)
  ).body.data;
  const variant = (
    await request(app)
      .post(`/products/${product.id}/variants`)
      .set("authorization", authorization)
      .send({ sku: "SHIRT-M", attributes: { size: "M" } })
      .expect(201)
  ).body.data;
  const warehouse = (
    await request(app)
      .post("/warehouses")
      .set("authorization", authorization)
      .send({ name: "Jakarta", code: "JKT" })
      .expect(201)
  ).body.data;

  const response = await request(app)
    .post("/inventory/adjustments")
    .set("authorization", authorization)
    .set("Idempotency-Key", "auth-adjustment")
    .send({ variantId: variant.id, warehouseId: warehouse.id, delta: 5 })
    .expect(201);

  assert.equal(response.body.data.performedByUserId, registration.user.id);

  const target = (
    await request(app)
      .post("/warehouses")
      .set("authorization", authorization)
      .send({ name: "Bandung", code: "BDG" })
      .expect(201)
  ).body.data;
  const transfer = await request(app)
    .post("/inventory/transfers")
    .set("authorization", authorization)
    .set("Idempotency-Key", "auth-transfer")
    .send({
      variantId: variant.id,
      sourceWarehouseId: warehouse.id,
      targetWarehouseId: target.id,
      quantity: 2,
    })
    .expect(201);
  assert.equal(
    transfer.body.data.transfer.performedByUserId,
    registration.user.id,
  );
});
