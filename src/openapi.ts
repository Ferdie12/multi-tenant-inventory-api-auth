const secured = { security: [{ bearerAuth: [] }] };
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
const jsonResponse = (
  description: string,
  schema: Record<string, unknown>,
) => ({
  description,
  content: { "application/json": { schema } },
});
const emptyResponse = (description: string) => ({ description });
const errorResponse = (description: string) =>
  jsonResponse(description, schemaReference("Error"));
type SuccessResponseOptions = { array?: boolean; paginated?: boolean };
const successResponse = (
  description: string,
  schemaName: string,
  { array = false, paginated = false }: SuccessResponseOptions = {},
) =>
  jsonResponse(description, {
    allOf: [
      schemaReference(
        paginated ? "PaginatedSuccessEnvelope" : "SuccessEnvelope",
      ),
      {
        type: "object",
        properties: {
          data: array
            ? { type: "array", items: schemaReference(schemaName) }
            : schemaReference(schemaName),
        },
      },
    ],
  });

const paths = {
  "/health": {
    get: {
      ...documented("System", "healthCheck"),
      summary: "Backward-compatible liveness check",
      responses: {
        200: successResponse("API process is live", "ServiceStatus"),
      },
    },
  },
  "/health/live": {
    get: {
      ...documented("System", "livenessCheck"),
      summary: "Process liveness check",
      responses: {
        200: successResponse("API process is live", "ServiceStatus"),
      },
    },
  },
  "/health/ready": {
    get: {
      ...documented("System", "readinessCheck"),
      summary: "PostgreSQL and Redis readiness check",
      responses: {
        200: successResponse("API dependencies are ready", "ServiceStatus"),
        503: errorResponse("A runtime dependency is unavailable"),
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
      responses: { 201: successResponse("Registered", "AuthSession") },
    },
  },
  "/auth/login": {
    post: {
      ...documented("Authentication", "login"),
      summary: "Login",
      description:
        "Authenticates the user and replaces the user's previous active session. Tokens from earlier sessions return 401 SESSION_REPLACED.",
      requestBody: jsonRequest("LoginRequest"),
      responses: { 200: successResponse("Authenticated", "AuthSession") },
    },
  },
  "/auth/me": {
    get: {
      ...secured,
      ...documented("Authentication", "getCurrentUser"),
      summary: "Current authentication context",
      responses: {
        200: successResponse("Current user", "AuthContext"),
        401: errorResponse("Invalid, expired, removed, or replaced session"),
      },
    },
  },
  "/members": {
    get: {
      ...secured,
      ...documented("Members", "listMembers"),
      summary: "List tenant members",
      parameters: parameterReferences("Page", "Limit"),
      responses: {
        200: successResponse("Members", "Member", {
          array: true,
          paginated: true,
        }),
      },
    },
    post: {
      ...secured,
      ...documented("Members", "createMember"),
      summary: "Create an ADMIN member",
      requestBody: jsonRequest("CreateMemberRequest"),
      responses: { 201: successResponse("Member created", "Member") },
    },
  },
  "/members/{membershipId}": {
    parameters: [{ $ref: "#/components/parameters/MembershipId" }],
    patch: {
      ...secured,
      ...documented("Members", "updateMember"),
      summary: "Change member role",
      requestBody: jsonRequest("UpdateMemberRequest"),
      responses: { 200: successResponse("Member updated", "Member") },
    },
    delete: {
      ...secured,
      ...documented("Members", "removeMember"),
      summary: "Remove a member",
      responses: { 204: emptyResponse("Member removed") },
    },
  },
  "/products": {
    get: {
      ...secured,
      ...documented("Products", "listProducts"),
      summary: "List active products",
      parameters: parameterReferences("Page", "Limit", "Search"),
      responses: {
        200: successResponse("Products", "Product", {
          array: true,
          paginated: true,
        }),
      },
    },
    post: {
      ...secured,
      ...documented("Products", "createProduct"),
      summary: "Create a product",
      requestBody: jsonRequest("CreateProductRequest"),
      responses: { 201: successResponse("Product created", "Product") },
    },
  },
  "/products/{productId}": {
    parameters: [{ $ref: "#/components/parameters/ProductId" }],
    get: {
      ...secured,
      ...documented("Products", "getProduct"),
      summary: "Get product",
      responses: { 200: successResponse("Product", "Product") },
    },
    patch: {
      ...secured,
      ...documented("Products", "updateProduct"),
      summary: "Update product",
      requestBody: jsonRequest("UpdateProductRequest"),
      responses: {
        200: successResponse("Product updated", "Product"),
        409: errorResponse("Conflict"),
      },
    },
    delete: {
      ...secured,
      ...documented("Products", "archiveProduct"),
      summary: "Archive product",
      description:
        "Archives the product and its active variants only when their total stock is zero. Archived product and variant SKUs remain reserved.",
      responses: {
        204: emptyResponse("Archived"),
        404: errorResponse("Product not found"),
        409: errorResponse("Product still contains stock"),
      },
    },
  },
  "/products/{productId}/variants": {
    parameters: [{ $ref: "#/components/parameters/ProductId" }],
    get: {
      ...secured,
      ...documented("Variants", "listVariants"),
      summary: "List active variants",
      responses: {
        200: successResponse("Variants", "Variant", { array: true }),
      },
    },
    post: {
      ...secured,
      ...documented("Variants", "createVariant"),
      summary: "Create a variant",
      requestBody: jsonRequest("CreateVariantRequest"),
      responses: { 201: successResponse("Variant created", "Variant") },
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
      responses: { 200: successResponse("Variant", "Variant") },
    },
    patch: {
      ...secured,
      ...documented("Variants", "updateVariant"),
      summary: "Update variant",
      requestBody: jsonRequest("UpdateVariantRequest"),
      responses: { 200: successResponse("Variant updated", "Variant") },
    },
    delete: {
      ...secured,
      ...documented("Variants", "archiveVariant"),
      summary: "Archive variant",
      description:
        "Archives the variant only when its stock is zero. The archived variant SKU remains reserved.",
      responses: {
        204: emptyResponse("Archived"),
        404: errorResponse("Product or variant not found"),
        409: errorResponse("Variant still contains stock"),
      },
    },
  },
  "/warehouses": {
    get: {
      ...secured,
      ...documented("Warehouses", "listWarehouses"),
      summary: "List active warehouses",
      parameters: parameterReferences("Page", "Limit", "Search"),
      responses: {
        200: successResponse("Warehouses", "Warehouse", {
          array: true,
          paginated: true,
        }),
      },
    },
    post: {
      ...secured,
      ...documented("Warehouses", "createWarehouse"),
      summary: "Create a warehouse",
      requestBody: jsonRequest("CreateWarehouseRequest"),
      responses: { 201: successResponse("Warehouse created", "Warehouse") },
    },
  },
  "/warehouses/{warehouseId}": {
    parameters: [{ $ref: "#/components/parameters/WarehouseId" }],
    get: {
      ...secured,
      ...documented("Warehouses", "getWarehouse"),
      summary: "Get warehouse",
      responses: { 200: successResponse("Warehouse", "Warehouse") },
    },
    patch: {
      ...secured,
      ...documented("Warehouses", "updateWarehouse"),
      summary: "Update warehouse",
      requestBody: jsonRequest("UpdateWarehouseRequest"),
      responses: { 200: successResponse("Warehouse updated", "Warehouse") },
    },
    delete: {
      ...secured,
      ...documented("Warehouses", "archiveWarehouse"),
      summary: "Archive warehouse",
      description:
        "Archives the warehouse only when its stock is zero. It is removed from active inventory views while adjustment and transfer history remain readable; the warehouse code remains reserved.",
      responses: {
        204: emptyResponse("Archived"),
        404: errorResponse("Warehouse not found"),
        409: errorResponse("Warehouse still contains stock"),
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
        200: successResponse("Warehouse inventory", "WarehouseInventory", {
          paginated: true,
        }),
        404: errorResponse("Warehouse not found"),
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
      responses: {
        200: successResponse("Stock levels", "StockLevel", {
          array: true,
          paginated: true,
        }),
      },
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
      responses: {
        200: successResponse("Summary", "StockSummary", { paginated: true }),
      },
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
      responses: {
        200: successResponse("Adjustments", "Adjustment", {
          array: true,
          paginated: true,
        }),
      },
    },
    post: {
      ...secured,
      ...documented("Adjustments", "createAdjustment"),
      summary: "Atomically adjust stock",
      parameters: parameterReferences("IdempotencyKey"),
      requestBody: jsonRequest("CreateAdjustmentRequest"),
      responses: {
        201: successResponse("Adjustment created", "AdjustmentResult"),
        409: errorResponse("Conflict"),
      },
    },
  },
  "/inventory/adjustments/{adjustmentId}": {
    parameters: [{ $ref: "#/components/parameters/AdjustmentId" }],
    get: {
      ...secured,
      ...documented("Adjustments", "getAdjustment"),
      summary: "Get adjustment",
      responses: { 200: successResponse("Adjustment", "Adjustment") },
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
      responses: {
        200: successResponse("Transfers", "Transfer", {
          array: true,
          paginated: true,
        }),
      },
    },
    post: {
      ...secured,
      ...documented("Transfers", "createTransfer"),
      summary: "Atomically transfer stock",
      parameters: parameterReferences("IdempotencyKey"),
      requestBody: jsonRequest("CreateTransferRequest"),
      responses: {
        201: successResponse("Transfer created", "TransferResult"),
        409: errorResponse("Conflict"),
      },
    },
  },
  "/inventory/transfers/{transferId}": {
    parameters: [{ $ref: "#/components/parameters/TransferId" }],
    get: {
      ...secured,
      ...documented("Transfers", "getTransfer"),
      summary: "Get transfer",
      responses: { 200: successResponse("Transfer", "Transfer") },
    },
  },
};

const httpMethods = new Set(["delete", "get", "patch", "post", "put"]);
type MutableOperation = {
  parameters?: unknown[];
  requestBody?: unknown;
  responses: Record<number, Record<string, unknown>>;
  security?: unknown;
};
const mutableOperation = (path: string, method: string) =>
  (paths as unknown as Record<string, Record<string, MutableOperation>>)[path][
    method
  ];
for (const [path, pathItem] of Object.entries(paths)) {
  const pathParameters = "parameters" in pathItem;
  for (const [method, candidate] of Object.entries(pathItem)) {
    if (!httpMethods.has(method)) continue;
    const operation = candidate as MutableOperation;
    const hasValidatedInput =
      Boolean(operation.requestBody) ||
      Boolean(operation.parameters?.length) ||
      pathParameters;

    if (hasValidatedInput) {
      operation.responses[400] ??= errorResponse("Request validation failed");
    }
    if (path.includes("{")) {
      operation.responses[404] ??= errorResponse("Resource not found");
    }
    if (operation.security) {
      operation.responses[401] ??= errorResponse(
        "Bearer token is missing, invalid, expired, or replaced",
      );
      operation.responses[403] ??= errorResponse("Insufficient tenant role");
    }
    if (!path.startsWith("/health")) {
      operation.responses[429] ??= errorResponse("Rate limit exceeded");
      operation.responses[503] ??= errorResponse(
        "Rate-limit dependency unavailable",
      );
    }
  }
}

mutableOperation("/auth/login", "post").responses[401] ??= errorResponse(
  "Invalid email or password",
);
for (const [path, method] of [
  ["/auth/register", "post"],
  ["/members", "post"],
  ["/members/{membershipId}", "patch"],
  ["/members/{membershipId}", "delete"],
  ["/products", "post"],
  ["/products/{productId}/variants", "post"],
  ["/products/{productId}/variants/{variantId}", "patch"],
  ["/warehouses", "post"],
  ["/warehouses/{warehouseId}", "patch"],
] as const) {
  const operation = mutableOperation(path, method);
  operation.responses[409] ??= errorResponse("Resource conflict");
}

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
      SuccessEnvelope: {
        type: "object",
        additionalProperties: false,
        required: ["status", "message", "data"],
        properties: {
          status: { const: "ok" },
          message: { type: "string" },
          data: {},
        },
      },
      PaginatedSuccessEnvelope: {
        allOf: [
          schemaReference("SuccessEnvelope"),
          {
            type: "object",
            required: ["pagination"],
            properties: { pagination: schemaReference("Pagination") },
          },
        ],
      },
      Pagination: {
        type: "object",
        additionalProperties: false,
        required: [
          "page",
          "limit",
          "totalItems",
          "totalPages",
          "hasNextPage",
          "hasPreviousPage",
        ],
        properties: {
          page: { type: "integer", minimum: 1 },
          limit: { type: "integer", minimum: 1, maximum: 100 },
          totalItems: { type: "integer", minimum: 0 },
          totalPages: { type: "integer", minimum: 0 },
          hasNextPage: { type: "boolean" },
          hasPreviousPage: { type: "boolean" },
        },
      },
      ServiceStatus: {
        type: "object",
        additionalProperties: false,
        required: ["service"],
        properties: { service: { const: "multi-tenant-inventory" } },
        example: { service: "multi-tenant-inventory" },
      },
      User: {
        type: "object",
        additionalProperties: false,
        required: ["id", "name", "email"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          email: { type: "string", format: "email" },
        },
      },
      Tenant: {
        type: "object",
        additionalProperties: false,
        required: ["id", "name"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      Membership: {
        type: "object",
        additionalProperties: false,
        required: ["id", "role"],
        properties: {
          id: { type: "string", format: "uuid" },
          role: { type: "string", enum: ["OWNER", "ADMIN"] },
        },
      },
      AuthSession: {
        type: "object",
        additionalProperties: false,
        required: [
          "user",
          "tenant",
          "membership",
          "accessToken",
          "tokenType",
          "expiresIn",
        ],
        properties: {
          user: schemaReference("User"),
          tenant: schemaReference("Tenant"),
          membership: schemaReference("Membership"),
          accessToken: { type: "string", writeOnly: true },
          tokenType: { const: "Bearer" },
          expiresIn: { type: "integer", minimum: 1 },
        },
        example: {
          user: {
            id: "11111111-1111-4111-8111-111111111111",
            name: "Owner",
            email: "owner@example.com",
          },
          tenant: {
            id: "22222222-2222-4222-8222-222222222222",
            name: "Acme",
          },
          membership: {
            id: "33333333-3333-4333-8333-333333333333",
            role: "OWNER",
          },
          accessToken: "signed-bearer-token",
          tokenType: "Bearer",
          expiresIn: 3600,
        },
      },
      AuthContext: {
        type: "object",
        additionalProperties: false,
        required: ["user", "tenant", "membership"],
        properties: {
          user: schemaReference("User"),
          tenant: schemaReference("Tenant"),
          membership: schemaReference("Membership"),
        },
      },
      Member: {
        type: "object",
        additionalProperties: false,
        required: ["id", "role", "createdAt", "user"],
        properties: {
          id: { type: "string", format: "uuid" },
          role: { type: "string", enum: ["OWNER", "ADMIN"] },
          createdAt: { type: "string", format: "date-time" },
          user: schemaReference("User"),
        },
      },
      Variant: {
        type: "object",
        additionalProperties: true,
        required: ["id", "productId", "sku", "attributes", "version"],
        properties: {
          id: { type: "string", format: "uuid" },
          productId: { type: "string", format: "uuid" },
          sku: { type: "string" },
          attributes: { type: "object", additionalProperties: true },
          version: { type: "integer", minimum: 1 },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      Product: {
        type: "object",
        additionalProperties: true,
        required: ["id", "name", "sku", "variantSchema", "version"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          sku: { type: "string" },
          variantSchema: schemaReference("VariantSchema"),
          variants: {
            type: "array",
            items: schemaReference("Variant"),
          },
          version: { type: "integer", minimum: 1 },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      Warehouse: {
        type: "object",
        additionalProperties: true,
        required: ["id", "name", "code", "version"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          code: { type: "string" },
          version: { type: "integer", minimum: 1 },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      StockLevel: {
        type: "object",
        additionalProperties: true,
        required: ["id", "variantId", "warehouseId", "quantity"],
        properties: {
          id: { type: "string", format: "uuid" },
          variantId: { type: "string", format: "uuid" },
          warehouseId: { type: "string", format: "uuid" },
          quantity: { type: "integer", minimum: 0 },
          updatedAt: { type: "string", format: "date-time" },
          warehouse: schemaReference("Warehouse"),
        },
      },
      WarehouseInventoryItem: {
        type: "object",
        additionalProperties: false,
        required: ["variant", "quantity", "updatedAt"],
        properties: {
          variant: {
            allOf: [
              schemaReference("Variant"),
              {
                type: "object",
                properties: { product: schemaReference("Product") },
              },
            ],
          },
          quantity: { type: "integer", minimum: 0 },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      WarehouseInventory: {
        type: "object",
        additionalProperties: false,
        required: ["warehouse", "totalQuantity", "variants"],
        properties: {
          warehouse: schemaReference("Warehouse"),
          totalQuantity: { type: "integer", minimum: 0 },
          variants: {
            type: "array",
            items: schemaReference("WarehouseInventoryItem"),
          },
        },
      },
      StockSummary: {
        type: "object",
        additionalProperties: false,
        required: ["variantId", "totalQuantity", "warehouses"],
        properties: {
          variantId: { type: "string", format: "uuid" },
          totalQuantity: { type: "integer", minimum: 0 },
          warehouses: {
            type: "array",
            items: schemaReference("StockLevel"),
          },
        },
      },
      Adjustment: {
        type: "object",
        additionalProperties: true,
        required: [
          "id",
          "variantId",
          "warehouseId",
          "delta",
          "balanceAfter",
          "createdAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          variantId: { type: "string", format: "uuid" },
          warehouseId: { type: "string", format: "uuid" },
          delta: { type: "integer" },
          balanceAfter: { type: "integer", minimum: 0 },
          reason: { type: ["string", "null"] },
          performedByUserId: { type: ["string", "null"], format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      AdjustmentResult: {
        type: "object",
        additionalProperties: false,
        required: ["id", "stockLevel"],
        properties: {
          id: { type: "string", format: "uuid" },
          stockLevel: schemaReference("StockLevel"),
        },
        example: {
          id: "44444444-4444-4444-8444-444444444444",
          stockLevel: {
            id: "55555555-5555-4555-8555-555555555555",
            variantId: "66666666-6666-4666-8666-666666666666",
            warehouseId: "77777777-7777-4777-8777-777777777777",
            quantity: 10,
          },
        },
      },
      Transfer: {
        type: "object",
        additionalProperties: true,
        required: [
          "id",
          "variantId",
          "sourceWarehouseId",
          "targetWarehouseId",
          "quantity",
          "sourceBalanceAfter",
          "targetBalanceAfter",
          "createdAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          variantId: { type: "string", format: "uuid" },
          sourceWarehouseId: { type: "string", format: "uuid" },
          targetWarehouseId: { type: "string", format: "uuid" },
          quantity: { type: "integer", minimum: 1 },
          sourceBalanceAfter: { type: "integer", minimum: 0 },
          targetBalanceAfter: { type: "integer", minimum: 0 },
          reason: { type: ["string", "null"] },
          performedByUserId: { type: ["string", "null"], format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      TransferResult: {
        type: "object",
        additionalProperties: false,
        required: ["transfer", "sourceStock", "targetStock"],
        properties: {
          transfer: schemaReference("Transfer"),
          sourceStock: schemaReference("StockLevel"),
          targetStock: schemaReference("StockLevel"),
        },
      },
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
