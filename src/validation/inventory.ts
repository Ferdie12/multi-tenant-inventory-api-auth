import Joi from "joi";

import { paginationInput, searchInput } from "./common";

export type WarehouseInput = { name: string; code: string };
export type WarehouseUpdateInput = { name?: string; code?: string; version: number };
export type WarehouseQuery = { page: number; limit: number; search?: string };
export type WarehouseInventoryQuery = { page: number; limit: number; search?: string };
export type WarehouseParams = { warehouseId: string };
export type AdjustmentInput = { variantId: string; warehouseId: string; delta: number; reason?: string | null };
export type TransferInput = { variantId: string; sourceWarehouseId: string; targetWarehouseId: string; quantity: number; reason?: string | null };
export type InventoryQuery = { page: number; limit: number; variantId: string; warehouseId?: string };
export type TransferQuery = { page: number; limit: number; variantId?: string };
export type AdjustmentParams = { adjustmentId: string };
export type TransferParams = { transferId: string };

export const idempotencyKeyInput = Joi.string()
  .trim()
  .min(1)
  .max(200)
  .required();

export const warehouseInput = Joi.object({
  name: Joi.string().trim().min(1).max(160).required(),
  code: Joi.string().trim().min(1).max(60).required(),
});

export const warehouseUpdateInput = Joi.object({
  name: Joi.string().trim().min(1).max(160),
  code: Joi.string().trim().min(1).max(60),
  version: Joi.number().integer().min(1).required(),
}).or("name", "code");

export const warehouseParams = Joi.object({
  warehouseId: Joi.string().guid({ version: "uuidv4" }).required(),
});

export const warehouseQuery = paginationInput.keys({
  search: searchInput,
});

export const warehouseInventoryQuery = paginationInput.keys({
  search: searchInput,
});

export const adjustmentInput = Joi.object({
  variantId: Joi.string().guid({ version: "uuidv4" }).required(),
  warehouseId: Joi.string().guid({ version: "uuidv4" }).required(),
  delta: Joi.number()
    .integer()
    .min(-2147483647)
    .max(2147483647)
    .invalid(0)
    .required(),
  reason: Joi.string().trim().max(300).allow(null).optional(),
});

export const inventoryQuery = paginationInput.keys({
  variantId: Joi.string().guid({ version: "uuidv4" }).required(),
  warehouseId: Joi.string().guid({ version: "uuidv4" }).optional(),
});

export const transferInput = Joi.object({
  variantId: Joi.string().guid({ version: "uuidv4" }).required(),
  sourceWarehouseId: Joi.string().guid({ version: "uuidv4" }).required(),
  targetWarehouseId: Joi.string().guid({ version: "uuidv4" }).required(),
  quantity: Joi.number().integer().min(1).max(2147483647).required(),
  reason: Joi.string().trim().max(300).allow(null).optional(),
});

export const transferQuery = paginationInput.keys({
  variantId: Joi.string().guid({ version: "uuidv4" }).optional(),
});

export const adjustmentParams = Joi.object({
  adjustmentId: Joi.string().guid({ version: "uuidv4" }).required(),
});

export const transferParams = Joi.object({
  transferId: Joi.string().guid({ version: "uuidv4" }).required(),
});
