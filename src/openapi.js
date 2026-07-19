const secured = { security: [{ bearerAuth: [] }] };
const response = (description) => ({ description });

const paths = {
  "/health": {
    get: {
      summary: "Health check",
      responses: { 200: response("API is ready") },
    },
  },
  "/auth/register": {
    post: {
      summary: "Register owner and tenant",
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/RegisterRequest" },
          },
        },
      },
      responses: { 201: response("Registered") },
    },
  },
  "/auth/login": {
    post: { summary: "Login", responses: { 200: response("Authenticated") } },
  },
  "/auth/me": {
    get: {
      ...secured,
      summary: "Current authentication context",
      responses: { 200: response("Current user") },
    },
  },
  "/members": {
    get: {
      ...secured,
      summary: "List tenant members",
      responses: { 200: response("Members") },
    },
    post: {
      ...secured,
      summary: "Create an ADMIN member",
      responses: { 201: response("Member created") },
    },
  },
  "/members/{membershipId}": {
    parameters: [{ $ref: "#/components/parameters/MembershipId" }],
    patch: {
      ...secured,
      summary: "Change member role",
      responses: { 200: response("Member updated") },
    },
    delete: {
      ...secured,
      summary: "Remove a member",
      responses: { 204: response("Member removed") },
    },
  },
  "/products": {
    get: {
      ...secured,
      summary: "List active products",
      responses: { 200: response("Products") },
    },
    post: {
      ...secured,
      summary: "Create a product",
      responses: { 201: response("Product created") },
    },
  },
  "/products/{productId}": {
    parameters: [{ $ref: "#/components/parameters/ProductId" }],
    get: {
      ...secured,
      summary: "Get product",
      responses: { 200: response("Product") },
    },
    patch: {
      ...secured,
      summary: "Update product",
      responses: {
        200: response("Product updated"),
        409: response("Conflict"),
      },
    },
    delete: {
      ...secured,
      summary: "Archive product",
      responses: { 204: response("Archived") },
    },
  },
  "/products/{productId}/variants": {
    parameters: [{ $ref: "#/components/parameters/ProductId" }],
    get: {
      ...secured,
      summary: "List active variants",
      responses: { 200: response("Variants") },
    },
    post: {
      ...secured,
      summary: "Create a variant",
      responses: { 201: response("Variant created") },
    },
  },
  "/products/{productId}/variants/{variantId}": {
    parameters: [
      { $ref: "#/components/parameters/ProductId" },
      { $ref: "#/components/parameters/VariantId" },
    ],
    get: {
      ...secured,
      summary: "Get variant",
      responses: { 200: response("Variant") },
    },
    patch: {
      ...secured,
      summary: "Update variant",
      responses: { 200: response("Variant updated") },
    },
    delete: {
      ...secured,
      summary: "Archive variant",
      responses: { 204: response("Archived") },
    },
  },
  "/warehouses": {
    get: {
      ...secured,
      summary: "List active warehouses",
      responses: { 200: response("Warehouses") },
    },
    post: {
      ...secured,
      summary: "Create a warehouse",
      responses: { 201: response("Warehouse created") },
    },
  },
  "/warehouses/{warehouseId}": {
    parameters: [{ $ref: "#/components/parameters/WarehouseId" }],
    get: {
      ...secured,
      summary: "Get warehouse",
      responses: { 200: response("Warehouse") },
    },
    patch: {
      ...secured,
      summary: "Update warehouse",
      responses: { 200: response("Warehouse updated") },
    },
    delete: {
      ...secured,
      summary: "Archive warehouse",
      responses: { 204: response("Archived") },
    },
  },
  "/inventory": {
    get: {
      ...secured,
      summary: "List stock levels",
      responses: { 200: response("Stock levels") },
    },
  },
  "/inventory/summary": {
    get: {
      ...secured,
      summary: "Summarize stock",
      responses: { 200: response("Summary") },
    },
  },
  "/inventory/adjustments": {
    get: {
      ...secured,
      summary: "List adjustment ledger",
      responses: { 200: response("Adjustments") },
    },
    post: {
      ...secured,
      summary: "Atomically adjust stock",
      parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }],
      responses: {
        201: response("Adjustment created"),
        409: response("Conflict"),
      },
    },
  },
  "/inventory/adjustments/{adjustmentId}": {
    parameters: [{ $ref: "#/components/parameters/AdjustmentId" }],
    get: {
      ...secured,
      summary: "Get adjustment",
      responses: { 200: response("Adjustment") },
    },
  },
  "/inventory/transfers": {
    get: {
      ...secured,
      summary: "List transfers",
      responses: { 200: response("Transfers") },
    },
    post: {
      ...secured,
      summary: "Atomically transfer stock",
      parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }],
      responses: {
        201: response("Transfer created"),
        409: response("Conflict"),
      },
    },
  },
  "/inventory/transfers/{transferId}": {
    parameters: [{ $ref: "#/components/parameters/TransferId" }],
    get: {
      ...secured,
      summary: "Get transfer",
      responses: { 200: response("Transfer") },
    },
  },
};

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "Multi-tenant Inventory API",
    version: "2.0.0",
    description:
      "Tenant-isolated inventory with role authorization, archive semantics, and idempotent stock mutations.",
  },
  servers: [{ url: "/", description: "Current server" }],
  tags: [
    { name: "Auth" },
    { name: "Members" },
    { name: "Catalog" },
    { name: "Inventory" },
  ],
  paths,
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
    parameters: {
      ProductId: {
        name: "productId",
        in: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
      VariantId: {
        name: "variantId",
        in: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
      WarehouseId: {
        name: "warehouseId",
        in: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
      AdjustmentId: {
        name: "adjustmentId",
        in: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
      TransferId: {
        name: "transferId",
        in: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
      MembershipId: {
        name: "membershipId",
        in: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
      IdempotencyKey: {
        name: "Idempotency-Key",
        in: "header",
        required: false,
        schema: { type: "string", maxLength: 200 },
      },
    },
    schemas: {
      RegisterRequest: {
        type: "object",
        required: ["tenantName", "name", "email", "password"],
        properties: {
          tenantName: { type: "string" },
          name: { type: "string" },
          email: { type: "string", format: "email" },
          password: { type: "string", format: "password" },
        },
      },
      Error: {
        type: "object",
        required: ["status", "message"],
        properties: {
          status: { const: "error" },
          code: { type: "string" },
          message: { type: "string" },
          errors: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
};

export const swaggerHtml = `<!doctype html><html><head><title>Inventory API Docs</title><link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script><script>window.ui=SwaggerUIBundle({url:'/openapi.json',dom_id:'#swagger-ui'});</script></body></html>`;
