import { Router } from "express";

import {
  createProductController,
  createVariantController,
  listProductsController
} from "../controller/catalog.js";
import { requireTenant } from "../middleware/tenant.js";
import { requireCatalogManager } from "../middleware/role.js";

export const catalogRouter = Router();

catalogRouter.post("/products", requireTenant, requireCatalogManager, createProductController);
catalogRouter.get("/products", requireTenant, requireCatalogManager, listProductsController);
catalogRouter.post(
  "/products/:productId/variants",
  requireTenant,
  requireCatalogManager,
  createVariantController
);
