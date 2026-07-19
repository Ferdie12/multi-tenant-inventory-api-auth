const secured = { security: [{ bearerAuth: [] }] };
const response = (description: string) => ({ description });
const documented = (tag: string, operationId: string) => ({
  tags: [tag],
  operationId,
});
const schemaReference = (name: string) => ({
  $ref: `#/components/schemas/${name}`,
});
const parameterReferences = (...names: string[]) =>
  names.map((name) => ({ $ref: `#/components/parameters/${name}` }));
const jsonRequest = (schemaName: string) => ({
  required: true,
  content: {
    "application/json": {
      schema: schemaReference(schemaName),
    },
  },
});

const paths = {
  "/health": {
    get: {
      ...documented("System", "healthCheck"),
      summary: "Backward-compatible liveness check",
      responses: { 200: response("API process is live") },
    },
  },
  "/health/live": {
    get: {
      ...documented("System", "livenessCheck"),
      summary: "Process liveness check",
      responses: { 200: response("API process is live") },
    },
  },
  "/health/ready": {
    get: {
      ...documented("System", "readinessCheck"),
      summary: "PostgreSQL and Redis readiness check",
      responses: {
        200: response("API dependencies are ready"),
        503: response("A runtime dependency is unavailable"),
      },
    },
  },
  "/auth/register": {
    post: {
      ...documented("Authentication", "registerOwner"),
      summary: "Register owner and tenant",
      description:
        "Creates the user's first active session. Issuing a later login token replaces this session.",
      requestBody: jsonRequest("RegisterRequest"),
      responses: { 201: response("Registered") },
    },
  },
  "/auth/login": {
    post: {
      ...documented("Authentication", "login"),
      summary: "Login",
      description:
        "Authenticates the user and replaces the user's previous active session. Tokens from earlier sessions return 401 SESSION_REPLACED.",
      requestBody: jsonRequest("LoginRequest"),
      responses: { 200: response("Authenticated") },
    },
  },
  "/auth/me": {
    get: {
      ...secured,
      ...documented("Authentication", "getCurrentUser"),
      summary: "Current authentication context",
      responses: {
        200: response("Current user"),
        401: response("Invalid, expired, removed, or replaced session"),
      },
    },
  },
  "/members": {
    get: {
      ...secured,
      ...documented("Members", "listMembers"),
      summary: "List tenant members",
      parameters: parameterReferences("Page", "Limit"),
      responses: { 200: response("Members") },
    },
    post: {
      ...secured,
      ...documented("Members", "createMember"),
      summary: "Create an ADMIN member",
      requestBody: jsonRequest("CreateMemberRequest"),
      responses: { 201: response("Member created") },
    },
  },
  "/members/{membershipId}": {
    parameters: [{ $ref: "#/components/parameters/MembershipId" }],
    patch: {
      ...secured,
      ...documented("Members", "updateMember"),
      summary: "Change member role",
      requestBody: jsonRequest("UpdateMemberRequest"),
      responses: { 200: response("Member updated") },
    },
    delete: {
      ...secured,
      ...documented("Members", "removeMember"),
      summary: "Remove a member",
      responses: { 204: response("Member removed") },
    },
  },
  "/products": {
    get: {
      ...secured,
      ...documented("Products", "listProducts"),
      summary: "List active products",
      parameters: parameterReferences("Page", "Limit", "Search"),
      responses: { 200: response("Products") },
    },
    post: {
      ...secured,
      ...documented("Products", "createProduct"),
      summary: "Create a product",
      requestBody: jsonRequest("CreateProductRequest"),
      responses: { 201: response("Product created") },
    },
  },
  "/products/{productId}": {
    parameters: [{ $ref: "#/components/parameters/ProductId" }],
    get: {
      ...secured,
      ...documented("Products", "getProduct"),
      summary: "Get product",
      responses: { 200: response("Product") },
    },
    patch: {
      ...secured,
      ...documented("Products", "updateProduct"),
      summary: "Update product",
      requestBody: jsonRequest("UpdateProductRequest"),
      responses: {
        200: response("Product updated"),
        409: response("Conflict"),
      },
    },
    delete: {
      ...secured,
      ...documented("Products", "archiveProduct"),
      summary: "Archive product",
      description:
        "Archives the product and its active variants only when their total stock is zero. Archived product and variant SKUs remain reserved.",
      responses: {
        204: response("Archived"),
        404: response("Product not found"),
        409: response("Product still contains stock"),
      },
    },
  },
  "/products/{productId}/variants": {
    parameters: [{ $ref: "#/components/parameters/ProductId" }],
    get: {
      ...secured,
      ...documented("Variants", "listVariants"),
      summary: "List active variants",
      responses: { 200: response("Variants") },
    },
    post: {
      ...secured,
      ...documented("Variants", "createVariant"),
      summary: "Create a variant",
      requestBody: jsonRequest("CreateVariantRequest"),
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
      ...documented("Variants", "getVariant"),
      summary: "Get variant",
      responses: { 200: response("Variant") },
    },
    patch: {
      ...secured,
      ...documented("Variants", "updateVariant"),
      summary: "Update variant",
      requestBody: jsonRequest("UpdateVariantRequest"),
      responses: { 200: response("Variant updated") },
    },
    delete: {
      ...secured,
      ...documented("Variants", "archiveVariant"),
      summary: "Archive variant",
      description:
        "Archives the variant only when its stock is zero. The archived variant SKU remains reserved.",
      responses: {
        204: response("Archived"),
        404: response("Product or variant not found"),
        409: response("Variant still contains stock"),
      },
    },
  },
  "/warehouses": {
    get: {
      ...secured,
      ...documented("Warehouses", "listWarehouses"),
      summary: "List active warehouses",
      parameters: parameterReferences("Page", "Limit", "Search"),
      responses: { 200: response("Warehouses") },
    },
    post: {
      ...secured,
      ...documented("Warehouses", "createWarehouse"),
      summary: "Create a warehouse",
      requestBody: jsonRequest("CreateWarehouseRequest"),
      responses: { 201: response("Warehouse created") },
    },
  },
  "/warehouses/{warehouseId}": {
    parameters: [{ $ref: "#/components/parameters/WarehouseId" }],
    get: {
      ...secured,
      ...documented("Warehouses", "getWarehouse"),
      summary: "Get warehouse",
      responses: { 200: response("Warehouse") },
    },
    patch: {
      ...secured,
      ...documented("Warehouses", "updateWarehouse"),
      summary: "Update warehouse",
      requestBody: jsonRequest("UpdateWarehouseRequest"),
      responses: { 200: response("Warehouse updated") },
    },
    delete: {
      ...secured,
      ...documented("Warehouses", "archiveWarehouse"),
      summary: "Archive warehouse",
      description:
        "Archives the warehouse only when its stock is zero. It is removed from active inventory views while adjustment and transfer history remain readable; the warehouse code remains reserved.",
      responses: {
        204: response("Archived"),
        404: response("Warehouse not found"),
        409: response("Warehouse still contains stock"),
      },
    },
  },
  "/warehouses/{warehouseId}/inventory": {
    parameters: [{ $ref: "#/components/parameters/WarehouseId" }],
    get: {
      ...secured,
      ...documented("Warehouses", "getWarehouseInventory"),
      summary: "List Warehouse Variant inventory",
      description:
        "Lists current Product and Variant Stock Levels registered at the Warehouse, including zero-quantity levels. totalQuantity covers all matching rows across all result pages.",
      parameters: parameterReferences("Page", "Limit", "Search"),
      responses: {
        200: response("Warehouse inventory"),
        404: response("Warehouse not found"),
      },
    },
  },
  "/inventory": {
    get: {
      ...secured,
      ...documented("Stock", "listStockLevels"),
      summary: "List stock levels",
      parameters: parameterReferences(
        "Page",
        "Limit",
        "VariantIdFilter",
        "WarehouseIdFilter",
      ),
      responses: { 200: response("Stock levels") },
    },
  },
  "/inventory/summary": {
    get: {
      ...secured,
      ...documented("Stock", "summarizeStock"),
      summary: "Summarize stock",
      parameters: parameterReferences(
        "Page",
        "Limit",
        "VariantIdFilter",
        "WarehouseIdFilter",
      ),
      responses: { 200: response("Summary") },
    },
  },
  "/inventory/adjustments": {
    get: {
      ...secured,
      ...documented("Adjustments", "listAdjustments"),
      summary: "List adjustment ledger",
      parameters: parameterReferences(
        "Page",
        "Limit",
        "VariantIdFilter",
        "WarehouseIdFilter",
      ),
      responses: { 200: response("Adjustments") },
    },
    post: {
      ...secured,
      ...documented("Adjustments", "createAdjustment"),
      summary: "Atomically adjust stock",
      parameters: parameterReferences("IdempotencyKey"),
      requestBody: jsonRequest("CreateAdjustmentRequest"),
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
      ...documented("Adjustments", "getAdjustment"),
      summary: "Get adjustment",
      responses: { 200: response("Adjustment") },
    },
  },
  "/inventory/transfers": {
    get: {
      ...secured,
      ...documented("Transfers", "listTransfers"),
      summary: "List transfers",
      parameters: parameterReferences(
        "Page",
        "Limit",
        "VariantIdFilterOptional",
      ),
      responses: { 200: response("Transfers") },
    },
    post: {
      ...secured,
      ...documented("Transfers", "createTransfer"),
      summary: "Atomically transfer stock",
      parameters: parameterReferences("IdempotencyKey"),
      requestBody: jsonRequest("CreateTransferRequest"),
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
      ...documented("Transfers", "getTransfer"),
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
    { name: "System" },
    { name: "Authentication" },
    { name: "Members" },
    { name: "Products" },
    { name: "Variants" },
    { name: "Warehouses" },
    { name: "Stock" },
    { name: "Adjustments" },
    { name: "Transfers" },
  ],
  paths,
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description:
          "Only the latest token generation for the current tenant membership is accepted.",
      },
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
        required: true,
        schema: { type: "string", minLength: 1, maxLength: 200 },
      },
      Page: {
        name: "page",
        in: "query",
        required: false,
        schema: { type: "integer", minimum: 1, default: 1 },
      },
      Limit: {
        name: "limit",
        in: "query",
        required: false,
        schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
      },
      Search: {
        name: "search",
        in: "query",
        required: false,
        description:
          "Trimmed, case-insensitive partial match. Empty or whitespace-only values preserve the unfiltered result.",
        schema: { type: "string", maxLength: 200, default: "" },
      },
      VariantIdFilter: {
        name: "variantId",
        in: "query",
        required: true,
        schema: { type: "string", format: "uuid" },
      },
      VariantIdFilterOptional: {
        name: "variantId",
        in: "query",
        required: false,
        schema: { type: "string", format: "uuid" },
      },
      WarehouseIdFilter: {
        name: "warehouseId",
        in: "query",
        required: false,
        schema: { type: "string", format: "uuid" },
      },
    },
    schemas: {
      RegisterRequest: {
        type: "object",
        additionalProperties: false,
        required: ["tenantName", "name", "email", "password"],
        properties: {
          tenantName: { type: "string", minLength: 1, maxLength: 120 },
          name: { type: "string", minLength: 1, maxLength: 120 },
          email: { type: "string", format: "email", maxLength: 254 },
          password: {
            type: "string",
            format: "password",
            minLength: 9,
            maxLength: 128,
            description:
              "New password: 9–128 Unicode characters, including at least one uppercase letter and one punctuation mark or symbol; control characters are not allowed.",
            writeOnly: true,
          },
        },
      },
      LoginRequest: {
        type: "object",
        additionalProperties: false,
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email", maxLength: 254 },
          password: {
            type: "string",
            format: "password",
            minLength: 1,
            maxLength: 128,
            description:
              "Password used for login. Accepts legacy passwords for backward compatibility; 1–128 Unicode characters.",
            writeOnly: true,
          },
        },
      },
      CreateMemberRequest: {
        type: "object",
        additionalProperties: false,
        required: ["name", "email", "password", "role"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 160 },
          email: { type: "string", format: "email", maxLength: 254 },
          password: {
            type: "string",
            format: "password",
            minLength: 9,
            maxLength: 128,
            description:
              "New password: 9–128 Unicode characters, including at least one uppercase letter and one punctuation mark or symbol; control characters are not allowed.",
            writeOnly: true,
          },
          role: { type: "string", enum: ["ADMIN"] },
        },
      },
      UpdateMemberRequest: {
        type: "object",
        additionalProperties: false,
        required: ["role"],
        properties: {
          role: { type: "string", enum: ["ADMIN"] },
        },
      },
      StringVariantAttributeRule: {
        type: "object",
        additionalProperties: false,
        required: ["type"],
        properties: {
          type: { const: "string" },
          required: { type: "boolean", default: false },
          values: {
            type: "array",
            minItems: 1,
            items: { type: "string" },
          },
        },
      },
      NumberVariantAttributeRule: {
        type: "object",
        additionalProperties: false,
        required: ["type"],
        properties: {
          type: { const: "number" },
          required: { type: "boolean", default: false },
          min: { type: "number" },
          max: { type: "number" },
        },
      },
      BooleanVariantAttributeRule: {
        type: "object",
        additionalProperties: false,
        required: ["type"],
        properties: {
          type: { const: "boolean" },
          required: { type: "boolean", default: false },
        },
      },
      VariantAttributeRule: {
        oneOf: [
          schemaReference("StringVariantAttributeRule"),
          schemaReference("NumberVariantAttributeRule"),
          schemaReference("BooleanVariantAttributeRule"),
        ],
      },
      VariantSchema: {
        type: "object",
        minProperties: 1,
        propertyNames: { minLength: 1, maxLength: 80 },
        additionalProperties: schemaReference("VariantAttributeRule"),
      },
      CreateProductRequest: {
        type: "object",
        additionalProperties: false,
        required: ["name", "sku", "variantSchema"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 200 },
          sku: { type: "string", minLength: 1, maxLength: 100 },
          variantSchema: schemaReference("VariantSchema"),
        },
      },
      UpdateProductRequest: {
        type: "object",
        additionalProperties: false,
        required: ["version"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 200 },
          sku: { type: "string", minLength: 1, maxLength: 100 },
          variantSchema: schemaReference("VariantSchema"),
          version: { type: "integer", minimum: 1 },
        },
        anyOf: [
          { required: ["name"] },
          { required: ["sku"] },
          { required: ["variantSchema"] },
        ],
      },
      CreateVariantRequest: {
        type: "object",
        additionalProperties: false,
        required: ["sku", "attributes"],
        properties: {
          sku: { type: "string", minLength: 1, maxLength: 100 },
          attributes: { type: "object" },
        },
      },
      UpdateVariantRequest: {
        type: "object",
        additionalProperties: false,
        required: ["version"],
        properties: {
          sku: { type: "string", minLength: 1, maxLength: 100 },
          attributes: { type: "object" },
          version: { type: "integer", minimum: 1 },
        },
        anyOf: [{ required: ["sku"] }, { required: ["attributes"] }],
      },
      CreateWarehouseRequest: {
        type: "object",
        additionalProperties: false,
        required: ["name", "code"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 160 },
          code: { type: "string", minLength: 1, maxLength: 60 },
        },
      },
      UpdateWarehouseRequest: {
        type: "object",
        additionalProperties: false,
        required: ["version"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 160 },
          code: { type: "string", minLength: 1, maxLength: 60 },
          version: { type: "integer", minimum: 1 },
        },
        anyOf: [{ required: ["name"] }, { required: ["code"] }],
      },
      CreateAdjustmentRequest: {
        type: "object",
        additionalProperties: false,
        required: ["variantId", "warehouseId", "delta"],
        properties: {
          variantId: { type: "string", format: "uuid" },
          warehouseId: { type: "string", format: "uuid" },
          delta: {
            type: "integer",
            minimum: -2147483647,
            maximum: 2147483647,
            not: { const: 0 },
          },
          reason: { type: ["string", "null"], maxLength: 300 },
        },
      },
      CreateTransferRequest: {
        type: "object",
        additionalProperties: false,
        required: [
          "variantId",
          "sourceWarehouseId",
          "targetWarehouseId",
          "quantity",
        ],
        properties: {
          variantId: { type: "string", format: "uuid" },
          sourceWarehouseId: { type: "string", format: "uuid" },
          targetWarehouseId: { type: "string", format: "uuid" },
          quantity: { type: "integer", minimum: 1, maximum: 2147483647 },
          reason: { type: ["string", "null"], maxLength: 300 },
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

export const swaggerHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Inventory API Docs</title><link rel="stylesheet" href="/docs-assets/swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="/docs-assets/swagger-ui-bundle.js"></script><script src="/docs/swagger-initializer.js"></script></body></html>`;
