import {
  adjustInventory,
  createWarehouse,
  listInventory,
  listInventoryAdjustments,
  listInventorySummary,
  transferInventory,
  listWarehouses,
  getWarehouse,
  getWarehouseInventory,
  updateWarehouse,
  archiveWarehouse,
  getInventoryAdjustment,
  listTransfers,
  getTransfer,
} from "../service/inventory";
import { validate } from "../validation/common";
import {
  adjustmentInput,
  adjustmentParams,
  idempotencyKeyInput,
  inventoryQuery,
  transferInput,
  transferParams,
  transferQuery,
  warehouseInput,
  warehouseInventoryQuery,
  warehouseParams,
  warehouseQuery,
  warehouseUpdateInput,
  type AdjustmentInput,
  type AdjustmentParams,
  type InventoryQuery,
  type TransferInput,
  type TransferParams,
  type TransferQuery,
  type WarehouseInput,
  type WarehouseInventoryQuery,
  type WarehouseParams,
  type WarehouseQuery,
  type WarehouseUpdateInput,
} from "../validation/inventory";
import { sendSuccess } from "../response/api-response";
import type { Request, Response } from "express";

function requestActor(req: Request) {
  return req.userId
    ? { userId: req.userId, membershipId: req.auth.membership.id }
    : undefined;
}

export async function createWarehouseController(req: Request, res: Response) {
  const data = validate<WarehouseInput>(warehouseInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "Warehouse created successfully",
    data: await createWarehouse(req.tenantId, data, req.userId),
  });
}

export async function listWarehousesController(req: Request, res: Response) {
  const query = validate<WarehouseQuery>(warehouseQuery, req.query);
  const result = await listWarehouses(req.tenantId, query);
  return sendSuccess(res, {
    message: "Warehouses retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function getWarehouseController(req: Request, res: Response) {
  const { warehouseId } = validate<WarehouseParams>(warehouseParams, req.params);
  return sendSuccess(res, {
    message: "Warehouse retrieved successfully",
    data: await getWarehouse(req.tenantId, warehouseId),
  });
}

export async function getWarehouseInventoryController(
  req: Request,
  res: Response,
) {
  const { warehouseId } = validate<WarehouseParams>(
    warehouseParams,
    req.params,
  );
  const query = validate<WarehouseInventoryQuery>(
    warehouseInventoryQuery,
    req.query,
  );
  const result = await getWarehouseInventory(
    req.tenantId,
    warehouseId,
    query,
  );
  const { pagination: responsePagination, ...data } = result;
  return sendSuccess(res, {
    message: "Warehouse inventory retrieved successfully",
    data,
    pagination: responsePagination,
  });
}

export async function updateWarehouseController(req: Request, res: Response) {
  const { warehouseId } = validate<WarehouseParams>(warehouseParams, req.params);
  const input = validate<WarehouseUpdateInput>(warehouseUpdateInput, req.body);
  return sendSuccess(res, {
    message: "Warehouse updated successfully",
    data: await updateWarehouse(req.tenantId, warehouseId, input, req.userId),
  });
}

export async function archiveWarehouseController(req: Request, res: Response) {
  const { warehouseId } = validate<WarehouseParams>(warehouseParams, req.params);
  await archiveWarehouse(req.tenantId, warehouseId, req.userId);
  return res.status(204).send();
}

export async function createAdjustmentController(req: Request, res: Response) {
  const input = {
    ...validate<AdjustmentInput>(adjustmentInput, req.body),
    idempotencyKey: validate<string>(idempotencyKeyInput, req.get("Idempotency-Key")),
  };
  return sendSuccess(res, {
    status: 201,
    message: "Inventory adjusted successfully",
    data: await adjustInventory(req.tenantId, input, requestActor(req)),
  });
}

export async function createTransferController(req: Request, res: Response) {
  const input = {
    ...validate<TransferInput>(transferInput, req.body),
    idempotencyKey: validate<string>(idempotencyKeyInput, req.get("Idempotency-Key")),
  };
  return sendSuccess(res, {
    status: 201,
    message: "Stock transferred successfully",
    data: await transferInventory(req.tenantId, input, requestActor(req)),
  });
}

export async function getAdjustmentController(req: Request, res: Response) {
  const { adjustmentId } = validate<AdjustmentParams>(adjustmentParams, req.params);
  return sendSuccess(res, {
    message: "Inventory adjustment retrieved successfully",
    data: await getInventoryAdjustment(req.tenantId, adjustmentId),
  });
}

export async function listTransfersController(req: Request, res: Response) {
  const filters = validate<TransferQuery>(transferQuery, req.query);
  const result = await listTransfers(req.tenantId, filters);
  return sendSuccess(res, {
    message: "Stock transfers retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function getTransferController(req: Request, res: Response) {
  const { transferId } = validate<TransferParams>(transferParams, req.params);
  return sendSuccess(res, {
    message: "Stock transfer retrieved successfully",
    data: await getTransfer(req.tenantId, transferId),
  });
}

export async function listAdjustmentsController(req: Request, res: Response) {
  const filters = validate<InventoryQuery>(inventoryQuery, req.query);
  const result = await listInventoryAdjustments(req.tenantId, filters);
  return sendSuccess(res, {
    message: "Inventory adjustments retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function listStockLevelsController(req: Request, res: Response) {
  const filters = validate<InventoryQuery>(inventoryQuery, req.query);
  const result = await listInventory(req.tenantId, filters);
  return sendSuccess(res, {
    message: "Stock levels retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function listStockSummaryController(req: Request, res: Response) {
  const filters = validate<InventoryQuery>(inventoryQuery, req.query);
  const result = await listInventorySummary(req.tenantId, filters);
  const { pagination, ...data } = result;
  return sendSuccess(res, {
    message: "Inventory summary retrieved successfully",
    data,
    pagination,
  });
}
