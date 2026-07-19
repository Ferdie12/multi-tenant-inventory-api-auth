import {
  adjustInventory,
  createWarehouse,
  listInventory,
  listInventoryAdjustments,
  listInventorySummary,
  transferInventory,
  listWarehouses,
  getWarehouse,
  updateWarehouse,
  archiveWarehouse,
  getInventoryAdjustment,
  listTransfers,
  getTransfer,
} from "../service/inventory.js";
import { paginationInput, validate } from "../validation/common.js";
import {
  adjustmentInput,
  adjustmentParams,
  idempotencyKeyInput,
  inventoryQuery,
  transferInput,
  transferParams,
  transferQuery,
  warehouseInput,
  warehouseParams,
  warehouseUpdateInput,
} from "../validation/inventory.js";
import { sendSuccess } from "../response/api-response.js";

function requestActor(req) {
  return req.userId
    ? { userId: req.userId, membershipId: req.auth.membership.id }
    : undefined;
}

export async function createWarehouseController(req, res) {
  const data = validate(warehouseInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "Warehouse created successfully",
    data: await createWarehouse(req.tenantId, data, req.userId),
  });
}

export async function listWarehousesController(req, res) {
  const pagination = validate(paginationInput, req.query);
  const result = await listWarehouses(req.tenantId, pagination);
  return sendSuccess(res, {
    message: "Warehouses retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function getWarehouseController(req, res) {
  const { warehouseId } = validate(warehouseParams, req.params);
  return sendSuccess(res, {
    message: "Warehouse retrieved successfully",
    data: await getWarehouse(req.tenantId, warehouseId),
  });
}

export async function updateWarehouseController(req, res) {
  const { warehouseId } = validate(warehouseParams, req.params);
  const input = validate(warehouseUpdateInput, req.body);
  return sendSuccess(res, {
    message: "Warehouse updated successfully",
    data: await updateWarehouse(req.tenantId, warehouseId, input, req.userId),
  });
}

export async function archiveWarehouseController(req, res) {
  const { warehouseId } = validate(warehouseParams, req.params);
  await archiveWarehouse(req.tenantId, warehouseId, req.userId);
  return res.status(204).send();
}

export async function createAdjustmentController(req, res) {
  const input = {
    ...validate(adjustmentInput, req.body),
    idempotencyKey: validate(idempotencyKeyInput, req.get("Idempotency-Key")),
  };
  return sendSuccess(res, {
    status: 201,
    message: "Inventory adjusted successfully",
    data: await adjustInventory(req.tenantId, input, requestActor(req)),
  });
}

export async function createTransferController(req, res) {
  const input = {
    ...validate(transferInput, req.body),
    idempotencyKey: validate(idempotencyKeyInput, req.get("Idempotency-Key")),
  };
  return sendSuccess(res, {
    status: 201,
    message: "Stock transferred successfully",
    data: await transferInventory(req.tenantId, input, requestActor(req)),
  });
}

export async function getAdjustmentController(req, res) {
  const { adjustmentId } = validate(adjustmentParams, req.params);
  return sendSuccess(res, {
    message: "Inventory adjustment retrieved successfully",
    data: await getInventoryAdjustment(req.tenantId, adjustmentId),
  });
}

export async function listTransfersController(req, res) {
  const filters = validate(transferQuery, req.query);
  const result = await listTransfers(req.tenantId, filters);
  return sendSuccess(res, {
    message: "Stock transfers retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function getTransferController(req, res) {
  const { transferId } = validate(transferParams, req.params);
  return sendSuccess(res, {
    message: "Stock transfer retrieved successfully",
    data: await getTransfer(req.tenantId, transferId),
  });
}

export async function listAdjustmentsController(req, res) {
  const filters = validate(inventoryQuery, req.query);
  const result = await listInventoryAdjustments(req.tenantId, filters);
  return sendSuccess(res, {
    message: "Inventory adjustments retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function listStockLevelsController(req, res) {
  const filters = validate(inventoryQuery, req.query);
  const result = await listInventory(req.tenantId, filters);
  return sendSuccess(res, {
    message: "Stock levels retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function listStockSummaryController(req, res) {
  const filters = validate(inventoryQuery, req.query);
  const result = await listInventorySummary(req.tenantId, filters);
  const { pagination, ...data } = result;
  return sendSuccess(res, {
    message: "Inventory summary retrieved successfully",
    data,
    pagination,
  });
}
