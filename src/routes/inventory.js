import { Router } from "express";

import {
  createAdjustmentController,
  createTransferController,
  createWarehouseController,
  listAdjustmentsController,
  listStockLevelsController,
  listStockSummaryController
} from "../controller/inventory.js";
import { requireTenant } from "../middleware/tenant.js";
import { requireCatalogManager } from "../middleware/role.js";

export const inventoryRouter = Router();

inventoryRouter.post("/warehouses", requireTenant, requireCatalogManager, createWarehouseController);
inventoryRouter.post(
  "/inventory/adjustments",
  requireTenant,
  requireCatalogManager,
  createAdjustmentController
);
inventoryRouter.post(
  "/inventory/transfers",
  requireTenant,
  requireCatalogManager,
  createTransferController
);
inventoryRouter.get(
  "/inventory/adjustments",
  requireTenant,
  requireCatalogManager,
  listAdjustmentsController
);
inventoryRouter.get("/inventory", requireTenant, requireCatalogManager, listStockLevelsController);
inventoryRouter.get(
  "/inventory/summary",
  requireTenant,
  requireCatalogManager,
  listStockSummaryController
);
