import { prisma } from "../application/database";
import { HttpError } from "../error/response-error";
import { buildPagination } from "../validation/common";
import { serializableTransaction } from "../application/transaction";
import { writeAudit } from "./audit";
import type { Prisma } from "@prisma/client";
import type {
  AdjustmentInput,
  InventoryQuery,
  TransferInput,
  TransferQuery,
  WarehouseInput,
  WarehouseInventoryQuery,
  WarehouseQuery,
  WarehouseUpdateInput,
} from "../validation/inventory";

const MAX_STOCK_QUANTITY = 2147483647;
const active = { archivedAt: null };

type Actor = { userId: string; membershipId: string } | undefined;
type AdjustmentCommand = AdjustmentInput & { idempotencyKey: string };
type TransferCommand = TransferInput & { idempotencyKey: string };
type Database = typeof prisma | Prisma.TransactionClient;

function conflict(message: string, code?: string): HttpError {
  return new HttpError(409, message, undefined, code);
}

function versionWhere(version?: number): { version?: number } {
  return version === undefined ? {} : { version };
}

function resourceNotFound(name: string): never {
  throw new HttpError(404, `${name} not found`);
}

export async function createWarehouse(
  tenantId: string,
  data: WarehouseInput,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    const warehouse = await tx.warehouse.create({
      data: { ...data, tenantId },
    });
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "CREATE",
      resourceType: "Warehouse",
      resourceId: warehouse.id,
      after: { name: warehouse.name, code: warehouse.code },
    });
    return warehouse;
  });
}

export async function listWarehouses(
  tenantId: string,
  { page, limit, search }: WarehouseQuery,
) {
  const where: Prisma.WarehouseWhereInput = {
    tenantId,
    ...active,
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { code: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.warehouse.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.warehouse.count({ where }),
  ]);
  return { items, pagination: buildPagination(page, limit, total) };
}

export async function getWarehouse(tenantId: string, warehouseId: string) {
  const warehouse = await prisma.warehouse.findFirst({
    where: { id: warehouseId, tenantId, ...active },
  });
  if (!warehouse) resourceNotFound("Warehouse");
  return warehouse;
}

export async function getWarehouseInventory(
  tenantId: string,
  warehouseId: string,
  { page, limit, search }: WarehouseInventoryQuery,
) {
  return prisma.$transaction(
    async (tx) => {
      const warehouse = await tx.warehouse.findFirst({
        where: { id: warehouseId, tenantId, ...active },
        select: { id: true, name: true, code: true },
      });
      if (!warehouse) resourceNotFound("Warehouse");

      const where: Prisma.StockLevelWhereInput = {
        tenantId,
        warehouseId,
        variant: {
          ...active,
          product: active,
          ...(search
            ? {
                OR: [
                  { sku: { contains: search, mode: "insensitive" } },
                  {
                    product: {
                      name: { contains: search, mode: "insensitive" },
                    },
                  },
                  {
                    product: {
                      sku: { contains: search, mode: "insensitive" },
                    },
                  },
                ],
              }
            : {}),
        },
      };
      const variants = await tx.stockLevel.findMany({
        where,
        select: {
          quantity: true,
          updatedAt: true,
          variant: {
            select: {
              id: true,
              sku: true,
              attributes: true,
              product: { select: { id: true, name: true, sku: true } },
            },
          },
        },
        orderBy: { variantId: "asc" },
        skip: (page - 1) * limit,
        take: limit,
      });
      const totalItems = await tx.stockLevel.count({ where });
      const total = await tx.stockLevel.aggregate({
        where,
        _sum: { quantity: true },
      });

      return {
        warehouse,
        totalQuantity: total._sum.quantity ?? 0,
        variants,
        pagination: buildPagination(page, limit, totalItems),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function updateWarehouse(
  tenantId: string,
  warehouseId: string,
  input: WarehouseUpdateInput,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    const warehouse = await tx.warehouse.findFirst({
      where: { id: warehouseId, tenantId, ...active },
      include: {
        _count: {
          select: {
            stockLevels: true,
            adjustments: true,
            sourceTransfers: true,
            targetTransfers: true,
          },
        },
      },
    });
    if (!warehouse) resourceNotFound("Warehouse");
    const hasHistory = Object.values(warehouse._count as Record<string, number>).some(
      (count: number) => count > 0,
    );
    if (
      input.code !== undefined &&
      input.code !== warehouse.code &&
      hasHistory
    ) {
      throw conflict(
        "Warehouse code cannot change after inventory history exists",
        "WAREHOUSE_CODE_IMMUTABLE",
      );
    }
    const result = await tx.warehouse.updateMany({
      where: {
        id: warehouseId,
        tenantId,
        ...active,
        ...versionWhere(input.version),
      },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.code === undefined ? {} : { code: input.code }),
        version: { increment: 1 },
      },
    });
    if (result.count !== 1) {
      throw conflict(
        "Warehouse was modified by another request",
        "CONCURRENT_MODIFICATION",
      );
    }
    const resultValue = await tx.warehouse.findUnique({
      where: { id_tenantId: { id: warehouseId, tenantId } },
    });
    if (!resultValue) resourceNotFound("Warehouse");
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "UPDATE",
      resourceType: "Warehouse",
      resourceId: warehouseId,
      before: {
        name: warehouse.name,
        code: warehouse.code,
        version: warehouse.version,
      },
      after: {
        name: resultValue.name,
        code: resultValue.code,
        version: resultValue.version,
      },
    });
    return resultValue;
  });
}

export async function archiveWarehouse(tenantId: string, warehouseId: string, actorUserId: string) {
  return serializableTransaction(async (tx) => {
    const warehouse = await tx.warehouse.findFirst({
      where: { id: warehouseId, tenantId, ...active },
      include: { stockLevels: true },
    });
    if (!warehouse) resourceNotFound("Warehouse");
    const stock = warehouse.stockLevels.reduce(
      (sum, level) => sum + level.quantity,
      0,
    );
    if (stock > 0)
      throw conflict("Warehouse still contains stock", "WAREHOUSE_HAS_STOCK");
    await tx.warehouse.update({
      where: { id_tenantId: { id: warehouseId, tenantId } },
      data: { archivedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "ARCHIVE",
      resourceType: "Warehouse",
      resourceId: warehouseId,
      before: { archivedAt: null },
      after: { archivedAt: "set" },
    });
  });
}

async function requireActingUser(database: Database, tenantId: string, actor: Actor) {
  if (!actor) return null;
  const membership = await database.tenantMembership.findFirst({
    where: { id: actor.membershipId, userId: actor.userId, tenantId },
    select: { userId: true },
  });
  if (!membership)
    throw new HttpError(403, "User is not a member of this tenant");
  return membership.userId;
}

async function requireOwnedVariant(
  database: Database,
  tenantId: string,
  variantId: string,
  includeArchived = false,
) {
  const variant = await database.productVariant.findFirst({
    where: { id: variantId, tenantId, ...(includeArchived ? {} : active) },
    select: { id: true },
  });
  if (!variant) resourceNotFound("Variant");
}

async function requireOwnedWarehouse(
  database: Database,
  tenantId: string,
  warehouseId: string,
  includeArchived = false,
) {
  const warehouse = await database.warehouse.findFirst({
    where: { id: warehouseId, tenantId, ...(includeArchived ? {} : active) },
    select: { id: true },
  });
  if (!warehouse) resourceNotFound("Warehouse");
}

function allowedCurrentQuantity(delta: number) {
  return delta < 0
    ? { gte: Math.abs(delta) }
    : { lte: MAX_STOCK_QUANTITY - delta };
}

function rejectedAdjustment(delta: number): HttpError {
  return conflict(
    delta < 0 ? "Insufficient stock" : "Stock limit exceeded",
    delta < 0 ? "INSUFFICIENT_STOCK" : "STOCK_LIMIT_EXCEEDED",
  );
}

export async function adjustInventory(tenantId: string, input: AdjustmentCommand, actor: Actor) {
  return serializableTransaction(async (tx) => {
    const key = input.idempotencyKey;
    if (key) {
      const previous = await tx.inventoryAdjustment.findFirst({
        where: { tenantId, idempotencyKey: key },
      });
      if (previous) {
        const samePayload =
          previous.variantId === input.variantId &&
          previous.warehouseId === input.warehouseId &&
          previous.delta === input.delta &&
          (previous.reason ?? null) === (input.reason ?? null);
        if (!samePayload)
          throw conflict(
            "Idempotency key was already used with a different payload",
            "IDEMPOTENCY_CONFLICT",
          );
        const stockLevel = await tx.stockLevel.findUnique({
          where: {
            tenantId_variantId_warehouseId: {
              tenantId,
              variantId: previous.variantId,
              warehouseId: previous.warehouseId,
            },
          },
        });
        return {
          ...previous,
          stockLevel: { ...stockLevel, quantity: previous.balanceAfter },
        };
      }
    }
    const performedByUserId = await requireActingUser(tx, tenantId, actor);
    await requireOwnedVariant(tx, tenantId, input.variantId);
    await requireOwnedWarehouse(tx, tenantId, input.warehouseId);
    const stockKey = {
      tenantId,
      variantId: input.variantId,
      warehouseId: input.warehouseId,
    };
    await tx.stockLevel.upsert({
      where: { tenantId_variantId_warehouseId: stockKey },
      create: { ...stockKey, quantity: 0 },
      update: {},
    });
    const updated = await tx.stockLevel.updateMany({
      where: { ...stockKey, quantity: allowedCurrentQuantity(input.delta) },
      data: { quantity: { increment: input.delta } },
    });
    if (updated.count !== 1) throw rejectedAdjustment(input.delta);
    const stockLevel = await tx.stockLevel.findUnique({
      where: { tenantId_variantId_warehouseId: stockKey },
    });
    if (!stockLevel) resourceNotFound("Stock level");
    const adjustment = await tx.inventoryAdjustment.create({
      data: {
        ...stockKey,
        delta: input.delta,
        balanceAfter: stockLevel.quantity,
        reason: input.reason ?? null,
        performedByUserId: performedByUserId ?? null,
        idempotencyKey: key ?? null,
      },
    });
    return { ...adjustment, stockLevel };
  });
}

function transferCondition(source: boolean, quantity: number) {
  return source ? { gte: quantity } : { lte: MAX_STOCK_QUANTITY - quantity };
}

export async function transferInventory(tenantId: string, input: TransferCommand, actor: Actor) {
  if (input.sourceWarehouseId === input.targetWarehouseId)
    throw new HttpError(400, "Source and target warehouses must differ");
  return serializableTransaction(async (tx) => {
    const key = input.idempotencyKey;
    if (key) {
      const previous = await tx.stockTransfer.findFirst({
        where: { tenantId, idempotencyKey: key },
      });
      if (previous) {
        const samePayload =
          previous.variantId === input.variantId &&
          previous.sourceWarehouseId === input.sourceWarehouseId &&
          previous.targetWarehouseId === input.targetWarehouseId &&
          previous.quantity === input.quantity &&
          (previous.reason ?? null) === (input.reason ?? null);
        if (!samePayload)
          throw conflict(
            "Idempotency key was already used with a different payload",
            "IDEMPOTENCY_CONFLICT",
          );
        const [sourceStock, targetStock] = await Promise.all([
          tx.stockLevel.findUnique({
            where: {
              tenantId_variantId_warehouseId: {
                tenantId,
                variantId: previous.variantId,
                warehouseId: previous.sourceWarehouseId,
              },
            },
          }),
          tx.stockLevel.findUnique({
            where: {
              tenantId_variantId_warehouseId: {
                tenantId,
                variantId: previous.variantId,
                warehouseId: previous.targetWarehouseId,
              },
            },
          }),
        ]);
        return {
          transfer: previous,
          sourceStock: {
            ...sourceStock,
            quantity: previous.sourceBalanceAfter,
          },
          targetStock: {
            ...targetStock,
            quantity: previous.targetBalanceAfter,
          },
        };
      }
    }
    const performedByUserId = await requireActingUser(tx, tenantId, actor);
    await requireOwnedVariant(tx, tenantId, input.variantId);
    await requireOwnedWarehouse(tx, tenantId, input.sourceWarehouseId);
    await requireOwnedWarehouse(tx, tenantId, input.targetWarehouseId);
    const sourceKey = {
      tenantId,
      variantId: input.variantId,
      warehouseId: input.sourceWarehouseId,
    };
    const targetKey = { ...sourceKey, warehouseId: input.targetWarehouseId };
    const locations = [
      { key: sourceKey, source: true },
      { key: targetKey, source: false },
    ].sort((a, b) => a.key.warehouseId.localeCompare(b.key.warehouseId));
    for (const location of locations)
      await tx.stockLevel.upsert({
        where: { tenantId_variantId_warehouseId: location.key },
        create: { ...location.key, quantity: 0 },
        update: {},
      });
    for (const location of locations) {
      const updated = await tx.stockLevel.updateMany({
        where: {
          ...location.key,
          quantity: transferCondition(location.source, input.quantity),
        },
        data: {
          quantity: location.source
            ? { decrement: input.quantity }
            : { increment: input.quantity },
        },
      });
      if (updated.count !== 1)
        throw conflict(
          location.source ? "Insufficient stock" : "Stock limit exceeded",
          location.source ? "INSUFFICIENT_STOCK" : "STOCK_LIMIT_EXCEEDED",
        );
    }
    const sourceStock = await tx.stockLevel.findUnique({
      where: { tenantId_variantId_warehouseId: sourceKey },
    });
    const targetStock = await tx.stockLevel.findUnique({
      where: { tenantId_variantId_warehouseId: targetKey },
    });
    if (!sourceStock || !targetStock) resourceNotFound("Stock level");
    const transfer = await tx.stockTransfer.create({
      data: {
        tenantId,
        variantId: input.variantId,
        sourceWarehouseId: input.sourceWarehouseId,
        targetWarehouseId: input.targetWarehouseId,
        quantity: input.quantity,
        sourceBalanceAfter: sourceStock.quantity,
        targetBalanceAfter: targetStock.quantity,
        reason: input.reason ?? null,
        performedByUserId: performedByUserId ?? null,
        idempotencyKey: key ?? null,
      },
    });
    await tx.inventoryAdjustment.createMany({
      data: [
        {
          ...sourceKey,
          delta: -input.quantity,
          balanceAfter: sourceStock.quantity,
          reason: `Transfer ${transfer.id} out`,
          performedByUserId: performedByUserId ?? null,
        },
        {
          ...targetKey,
          delta: input.quantity,
          balanceAfter: targetStock.quantity,
          reason: `Transfer ${transfer.id} in`,
          performedByUserId: performedByUserId ?? null,
        },
      ],
    });
    return { transfer, sourceStock, targetStock };
  });
}

function paginationWhere(filters: { tenantId: string; variantId: string; warehouseId?: string }) {
  return {
    tenantId: filters.tenantId,
    variantId: filters.variantId,
    ...(filters.warehouseId ? { warehouseId: filters.warehouseId } : {}),
  };
}

function currentInventoryWhere(filters: {
  tenantId: string;
  variantId: string;
  warehouseId?: string;
}) {
  return {
    ...paginationWhere(filters),
    warehouse: active,
  };
}

export async function listInventory(tenantId: string, filters: InventoryQuery) {
  await requireOwnedVariant(prisma, tenantId, filters.variantId);
  if (filters.warehouseId) {
    await requireOwnedWarehouse(prisma, tenantId, filters.warehouseId);
  }
  const where = currentInventoryWhere({ ...filters, tenantId });
  const [items, total] = await prisma.$transaction([
    prisma.stockLevel.findMany({
      where,
      include: { warehouse: true },
      orderBy: { warehouseId: "asc" },
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
    }),
    prisma.stockLevel.count({ where }),
  ]);
  return {
    items,
    pagination: buildPagination(filters.page, filters.limit, total),
  };
}

export async function listInventorySummary(tenantId: string, filters: InventoryQuery) {
  const result = await listInventory(tenantId, filters);
  const total = await prisma.stockLevel.aggregate({
    where: currentInventoryWhere({ ...filters, tenantId }),
    _sum: { quantity: true },
  });
  return {
    variantId: filters.variantId,
    totalQuantity: total._sum.quantity ?? 0,
    warehouses: result.items,
    pagination: result.pagination,
  };
}

export async function listInventoryAdjustments(tenantId: string, filters: InventoryQuery) {
  await requireOwnedVariant(prisma, tenantId, filters.variantId, true);
  if (filters.warehouseId) {
    await requireOwnedWarehouse(prisma, tenantId, filters.warehouseId, true);
  }
  const where = paginationWhere({ ...filters, tenantId });
  const [items, total] = await prisma.$transaction([
    prisma.inventoryAdjustment.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
    }),
    prisma.inventoryAdjustment.count({ where }),
  ]);
  return {
    items,
    pagination: buildPagination(filters.page, filters.limit, total),
  };
}

export async function getInventoryAdjustment(tenantId: string, adjustmentId: string) {
  const adjustment = await prisma.inventoryAdjustment.findFirst({
    where: { id: adjustmentId, tenantId },
  });
  if (!adjustment) resourceNotFound("Adjustment");
  return adjustment;
}

export async function listTransfers(tenantId: string, filters: TransferQuery) {
  if (filters.variantId) {
    await requireOwnedVariant(prisma, tenantId, filters.variantId, true);
  }
  const where = {
    tenantId,
    ...(filters.variantId ? { variantId: filters.variantId } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.stockTransfer.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
    }),
    prisma.stockTransfer.count({ where }),
  ]);
  return {
    items,
    pagination: buildPagination(filters.page, filters.limit, total),
  };
}

export async function getTransfer(tenantId: string, transferId: string) {
  const transfer = await prisma.stockTransfer.findFirst({
    where: { id: transferId, tenantId },
  });
  if (!transfer) resourceNotFound("Transfer");
  return transfer;
}
