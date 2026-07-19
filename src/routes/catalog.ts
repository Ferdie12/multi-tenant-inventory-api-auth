import { Router } from "express";

import {
  createProductController,
  createVariantController,
  listProductsController,
  getProductController,
  updateProductController,
  archiveProductController,
  listVariantsController,
  getVariantController,
  updateVariantController,
  archiveVariantController,
} from "../controller/catalog.js";
import { requireTenant } from "../middleware/tenant.js";
import { requireCatalogManager } from "../middleware/role.js";

export const catalogRouter = Router();

catalogRouter.post(
  "/products",
  requireTenant,
  requireCatalogManager,
  createProductController,
);
catalogRouter.get(
  "/products",
  requireTenant,
  requireCatalogManager,
  listProductsController,
);
catalogRouter.get(
  "/products/:productId",
  requireTenant,
  requireCatalogManager,
  getProductController,
);
catalogRouter.patch(
  "/products/:productId",
  requireTenant,
  requireCatalogManager,
  updateProductController,
);
catalogRouter.delete(
  "/products/:productId",
  requireTenant,
  requireCatalogManager,
  archiveProductController,
);
catalogRouter.post(
  "/products/:productId/variants",
  requireTenant,
  requireCatalogManager,
  createVariantController,
);
catalogRouter.get(
  "/products/:productId/variants",
  requireTenant,
  requireCatalogManager,
  listVariantsController,
);
catalogRouter.get(
  "/products/:productId/variants/:variantId",
  requireTenant,
  requireCatalogManager,
  getVariantController,
);
catalogRouter.patch(
  "/products/:productId/variants/:variantId",
  requireTenant,
  requireCatalogManager,
  updateVariantController,
);
catalogRouter.delete(
  "/products/:productId/variants/:variantId",
  requireTenant,
  requireCatalogManager,
  archiveVariantController,
);
