import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";

import { createApp } from "../src/app";

const app = createApp();
const httpMethods = new Set([
  "delete",
  "get",
  "head",
  "options",
  "patch",
  "post",
  "put",
  "trace",
]);

type OpenApiOperation = {
  description?: string;
  operationId?: string;
  parameters?: OpenApiParameter[];
  requestBody?: {
    required?: boolean;
    content?: Record<string, { schema?: OpenApiSchema }>;
  };
  security?: Array<Record<string, string[]>>;
  responses?: Record<string, OpenApiResponse>;
  tags?: string[];
};

type OpenApiResponse = {
  content?: Record<string, { schema?: OpenApiSchema }>;
  description?: string;
};

type OpenApiParameter = {
  $ref?: string;
  in?: string;
  name?: string;
  required?: boolean;
  schema?: OpenApiSchema;
};

type OpenApiSchema = {
  $ref?: string;
  allOf?: OpenApiSchema[];
  description?: string;
  format?: string;
  maxLength?: number;
  minLength?: number;
  properties?: Record<string, OpenApiSchema>;
  type?: string | string[];
};

type OpenApiDocument = {
  components: {
    parameters: Record<string, OpenApiParameter>;
    schemas: Record<string, OpenApiSchema>;
  };
  tags: Array<{ name: string }>;
  paths: Record<string, Record<string, OpenApiOperation | OpenApiParameter[]>>;
};

function operations(document: OpenApiDocument) {
  return Object.entries(document.paths).flatMap(([path, pathItem]) =>
    Object.entries(pathItem)
      .filter(([method]) => httpMethods.has(method))
      .map(([method, operation]) => ({
        method,
        operation: operation as OpenApiOperation,
        path,
      })),
  );
}

function operation(document: OpenApiDocument, path: string, method: string) {
  return document.paths[path][method] as OpenApiOperation;
}

function parameterRefs(
  document: OpenApiDocument,
  path: string,
  method: string,
) {
  return (operation(document, path, method).parameters ?? [])
    .map((parameter) => parameter.$ref)
    .filter((reference): reference is string => Boolean(reference));
}

test("OpenAPI groups every operation by domain with a stable operation ID", async () => {
  const response = await request(app).get("/openapi.json").expect(200);
  const document = response.body as OpenApiDocument;
  const declaredTags = document.tags.map(({ name }) => name);
  const documentedOperations = operations(document);

  assert.deepEqual(declaredTags, [
    "System",
    "Authentication",
    "Members",
    "Products",
    "Variants",
    "Warehouses",
    "Stock",
    "Adjustments",
    "Transfers",
  ]);
  assert.equal(documentedOperations.length, 34);

  for (const { method, operation, path } of documentedOperations) {
    assert.equal(
      operation.tags?.length,
      1,
      `${method.toUpperCase()} ${path} must have exactly one tag`,
    );
    assert.ok(
      declaredTags.includes(operation.tags[0]),
      `${method.toUpperCase()} ${path} must use a declared tag`,
    );
    assert.ok(
      operation.operationId,
      `${method.toUpperCase()} ${path} must have an operationId`,
    );
  }

  const operationIds = documentedOperations.map(
    ({ operation }) => operation.operationId,
  );
  assert.equal(new Set(operationIds).size, operationIds.length);

  assert.deepEqual(operation(document, "/health", "get").tags, ["System"]);
  assert.equal(
    operation(document, "/health/live", "get").operationId,
    "livenessCheck",
  );
  assert.equal(
    operation(document, "/health/ready", "get").operationId,
    "readinessCheck",
  );
  assert.deepEqual(
    Object.keys(operation(document, "/health/ready", "get").responses ?? {}),
    ["200", "503"],
  );
  assert.deepEqual(operation(document, "/auth/register", "post").tags, [
    "Authentication",
  ]);
  assert.deepEqual(operation(document, "/members", "get").tags, ["Members"]);
  assert.deepEqual(operation(document, "/products", "get").tags, ["Products"]);
  assert.deepEqual(
    operation(document, "/products/{productId}/variants", "get").tags,
    ["Variants"],
  );
  assert.deepEqual(operation(document, "/warehouses", "get").tags, [
    "Warehouses",
  ]);
  assert.deepEqual(operation(document, "/inventory", "get").tags, ["Stock"]);
  assert.deepEqual(operation(document, "/inventory/adjustments", "get").tags, [
    "Adjustments",
  ]);
  assert.deepEqual(operation(document, "/inventory/transfers", "get").tags, [
    "Transfers",
  ]);
});

test("OpenAPI documents every accepted request input and access requirement", async () => {
  const response = await request(app).get("/openapi.json").expect(200);
  const document = response.body as OpenApiDocument;
  const requestBodies = new Map([
    ["POST /auth/register", "#/components/schemas/RegisterRequest"],
    ["POST /auth/login", "#/components/schemas/LoginRequest"],
    ["POST /members", "#/components/schemas/CreateMemberRequest"],
    [
      "PATCH /members/{membershipId}",
      "#/components/schemas/UpdateMemberRequest",
    ],
    ["POST /products", "#/components/schemas/CreateProductRequest"],
    [
      "PATCH /products/{productId}",
      "#/components/schemas/UpdateProductRequest",
    ],
    [
      "POST /products/{productId}/variants",
      "#/components/schemas/CreateVariantRequest",
    ],
    [
      "PATCH /products/{productId}/variants/{variantId}",
      "#/components/schemas/UpdateVariantRequest",
    ],
    ["POST /warehouses", "#/components/schemas/CreateWarehouseRequest"],
    [
      "PATCH /warehouses/{warehouseId}",
      "#/components/schemas/UpdateWarehouseRequest",
    ],
    [
      "POST /inventory/adjustments",
      "#/components/schemas/CreateAdjustmentRequest",
    ],
    ["POST /inventory/transfers", "#/components/schemas/CreateTransferRequest"],
  ]);

  for (const [key, expectedSchema] of requestBodies) {
    const [method, path] = key.split(" ");
    const requestBody = operation(
      document,
      path,
      method.toLowerCase(),
    ).requestBody;
    assert.equal(requestBody?.required, true, `${key} body must be required`);
    assert.equal(
      requestBody?.content?.["application/json"].schema?.$ref,
      expectedSchema,
      `${key} must reference its request schema`,
    );
  }

  const paginatedOperations = [
    "GET /members",
    "GET /products",
    "GET /warehouses",
    "GET /warehouses/{warehouseId}/inventory",
    "GET /inventory",
    "GET /inventory/summary",
    "GET /inventory/adjustments",
    "GET /inventory/transfers",
  ];
  for (const key of paginatedOperations) {
    const [method, path] = key.split(" ");
    const refs = parameterRefs(document, path, method.toLowerCase());
    assert.ok(
      refs.includes("#/components/parameters/Page"),
      `${key} needs page`,
    );
    assert.ok(
      refs.includes("#/components/parameters/Limit"),
      `${key} needs limit`,
    );
  }
  assert.deepEqual(
    parameterRefs(document, "/products/{productId}/variants", "get"),
    [],
  );

  for (const path of [
    "/products",
    "/warehouses",
    "/warehouses/{warehouseId}/inventory",
  ]) {
    assert.ok(
      parameterRefs(document, path, "get").includes(
        "#/components/parameters/Search",
      ),
      `GET ${path} needs search`,
    );
  }
  assert.ok(
    !parameterRefs(document, "/members", "get").includes(
      "#/components/parameters/Search",
    ),
    "GET /members must not advertise search",
  );

  for (const path of [
    "/inventory",
    "/inventory/summary",
    "/inventory/adjustments",
  ]) {
    const refs = parameterRefs(document, path, "get");
    assert.ok(refs.includes("#/components/parameters/VariantIdFilter"));
    assert.ok(refs.includes("#/components/parameters/WarehouseIdFilter"));
  }
  assert.ok(
    parameterRefs(document, "/inventory/transfers", "get").includes(
      "#/components/parameters/VariantIdFilterOptional",
    ),
  );

  for (const path of ["/inventory/adjustments", "/inventory/transfers"]) {
    assert.ok(
      parameterRefs(document, path, "post").includes(
        "#/components/parameters/IdempotencyKey",
      ),
    );
  }
  assert.equal(document.components.parameters.IdempotencyKey.required, true);
  assert.equal(
    document.components.parameters.IdempotencyKey.schema?.minLength,
    1,
  );
  assert.equal(
    document.components.parameters.IdempotencyKey.schema?.maxLength,
    200,
  );

  for (const parameter of Object.values(document.components.parameters)) {
    if (parameter.in === "path") {
      assert.equal(parameter.required, true);
      assert.equal(parameter.schema?.type, "string");
      assert.equal(parameter.schema?.format, "uuid");
    }
  }

  const publicOperations = new Set([
    "GET /health",
    "GET /health/live",
    "GET /health/ready",
    "POST /auth/register",
    "POST /auth/login",
  ]);
  for (const { method, operation: documentedOperation, path } of operations(
    document,
  )) {
    const key = `${method.toUpperCase()} ${path}`;
    if (publicOperations.has(key)) {
      assert.equal(documentedOperation.security, undefined);
    } else {
      assert.deepEqual(documentedOperation.security, [{ bearerAuth: [] }]);
    }
  }
});

test("OpenAPI documents password creation policy and legacy login compatibility", async () => {
  const response = await request(app).get("/openapi.json").expect(200);
  const document = response.body as OpenApiDocument;
  const registerPassword =
    document.components.schemas.RegisterRequest.properties?.password;
  const loginPassword =
    document.components.schemas.LoginRequest.properties?.password;
  const memberPassword =
    document.components.schemas.CreateMemberRequest.properties?.password;

  assert.equal(registerPassword?.minLength, 9);
  assert.equal(registerPassword?.maxLength, 128);
  assert.match(registerPassword?.description ?? "", /uppercase/i);
  assert.match(registerPassword?.description ?? "", /symbol|punctuation/i);
  assert.equal(loginPassword?.minLength, 1);
  assert.equal(loginPassword?.maxLength, 128);
  assert.match(loginPassword?.description ?? "", /legacy|backward/i);
  assert.equal(memberPassword?.minLength, 9);
  assert.equal(memberPassword?.maxLength, 128);
});

test("OpenAPI documents the latest-login-wins session lifecycle", async () => {
  const response = await request(app).get("/openapi.json").expect(200);
  const document = response.body as OpenApiDocument;
  const registration = operation(document, "/auth/register", "post");
  const login = operation(document, "/auth/login", "post");
  const currentUser = operation(document, "/auth/me", "get");

  assert.match(registration.description ?? "", /active session/i);
  assert.match(login.description ?? "", /replace.*session/i);
  for (const status of ["200", "401"]) {
    assert.ok(Object.keys(currentUser.responses ?? {}).includes(status));
  }
});

test("OpenAPI documents archive lifecycle rules and failure responses", async () => {
  const response = await request(app).get("/openapi.json").expect(200);
  const document = response.body as OpenApiDocument;
  const archiveOperations = [
    operation(document, "/products/{productId}", "delete"),
    operation(document, "/products/{productId}/variants/{variantId}", "delete"),
    operation(document, "/warehouses/{warehouseId}", "delete"),
  ];

  for (const archiveOperation of archiveOperations) {
    const statuses = Object.keys(archiveOperation.responses ?? {});
    for (const status of ["204", "404", "409"]) {
      assert.ok(statuses.includes(status));
    }
    assert.match(archiveOperation.description ?? "", /stock.*zero/i);
    assert.match(archiveOperation.description ?? "", /reserved/i);
  }

  const warehouseArchive = operation(
    document,
    "/warehouses/{warehouseId}",
    "delete",
  );
  assert.match(warehouseArchive.description ?? "", /active inventory/i);
  assert.match(warehouseArchive.description ?? "", /history/i);
});

test("OpenAPI documents the Warehouse inventory view", async () => {
  const response = await request(app).get("/openapi.json").expect(200);
  const document = response.body as OpenApiDocument;
  const path = "/warehouses/{warehouseId}/inventory";
  const warehouseInventory = operation(document, path, "get");
  const pathParameters = document.paths[path].parameters as OpenApiParameter[];

  assert.deepEqual(warehouseInventory.tags, ["Warehouses"]);
  assert.equal(warehouseInventory.operationId, "getWarehouseInventory");
  assert.deepEqual(warehouseInventory.security, [{ bearerAuth: [] }]);
  assert.deepEqual(parameterRefs(document, path, "get"), [
    "#/components/parameters/Page",
    "#/components/parameters/Limit",
    "#/components/parameters/Search",
  ]);
  assert.deepEqual(pathParameters, [
    { $ref: "#/components/parameters/WarehouseId" },
  ]);
  const statuses = Object.keys(warehouseInventory.responses ?? {});
  for (const status of ["200", "404"]) {
    assert.ok(statuses.includes(status));
  }
  assert.match(warehouseInventory.description ?? "", /zero/i);
  assert.match(warehouseInventory.description ?? "", /all.*page/i);
});

test("OpenAPI documents JSON response envelopes and domain schemas", async () => {
  const response = await request(app).get("/openapi.json").expect(200);
  const document = response.body as OpenApiDocument;

  for (const { method, operation: documentedOperation, path } of operations(
    document,
  )) {
    for (const [status, documentedResponse] of Object.entries(
      documentedOperation.responses ?? {},
    )) {
      const key = `${method.toUpperCase()} ${path} ${status}`;
      if (status === "204") {
        assert.equal(
          documentedResponse.content,
          undefined,
          `${key} is bodyless`,
        );
        continue;
      }

      const schema = documentedResponse.content?.["application/json"].schema;
      assert.ok(schema, `${key} must document its JSON response schema`);
      if (Number(status) >= 400) {
        assert.equal(
          schema.$ref,
          "#/components/schemas/Error",
          `${key} must use the shared error envelope`,
        );
      }
    }
  }

  for (const schemaName of [
    "SuccessEnvelope",
    "PaginatedSuccessEnvelope",
    "Pagination",
    "AuthSession",
    "Member",
    "Product",
    "Variant",
    "Warehouse",
    "WarehouseInventory",
    "StockLevel",
    "StockSummary",
    "Adjustment",
    "Transfer",
    "Error",
  ]) {
    assert.ok(
      document.components.schemas[schemaName],
      `${schemaName} must be a reusable response schema`,
    );
  }
});

test("OpenAPI documents authentication, validation, and business errors", async () => {
  const response = await request(app).get("/openapi.json").expect(200);
  const document = response.body as OpenApiDocument;

  for (const { method, operation: documentedOperation, path } of operations(
    document,
  )) {
    const key = `${method.toUpperCase()} ${path}`;
    const statuses = Object.keys(documentedOperation.responses ?? {});

    if (documentedOperation.security) {
      for (const status of ["401", "403", "429", "503"]) {
        assert.ok(statuses.includes(status), `${key} must document ${status}`);
      }
    }

    if (documentedOperation.requestBody || path.includes("{")) {
      assert.ok(statuses.includes("400"), `${key} must document validation`);
    }
    if (path.includes("{")) {
      assert.ok(statuses.includes("404"), `${key} must document not found`);
    }
  }

  for (const key of [
    "PATCH /products/{productId}",
    "DELETE /products/{productId}",
    "PATCH /products/{productId}/variants/{variantId}",
    "DELETE /products/{productId}/variants/{variantId}",
    "PATCH /warehouses/{warehouseId}",
    "DELETE /warehouses/{warehouseId}",
    "POST /inventory/adjustments",
    "POST /inventory/transfers",
  ]) {
    const [method, path] = key.split(" ");
    const statuses = Object.keys(
      operation(document, path, method.toLowerCase()).responses ?? {},
    );
    assert.ok(statuses.includes("409"), `${key} must document conflict`);
  }

  for (const path of ["/auth/register", "/auth/login"]) {
    const statuses = Object.keys(
      operation(document, path, "post").responses ?? {},
    );
    assert.ok(
      statuses.includes("400"),
      `POST ${path} must document validation`,
    );
    assert.ok(
      statuses.includes("429"),
      `POST ${path} must document throttling`,
    );
    assert.ok(
      statuses.includes("503"),
      `POST ${path} must document limiter outage`,
    );
  }
  assert.ok(
    Object.keys(
      operation(document, "/auth/login", "post").responses ?? {},
    ).includes("401"),
    "POST /auth/login must document invalid credentials",
  );
});
