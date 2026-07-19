import {
  archiveProduct,
  archiveVariant,
  createProduct,
  createVariant,
  getProduct,
  getVariant,
  listProducts,
  listVariants,
  updateProduct,
  updateVariant,
} from "../service/catalog.js";
import { sendSuccess } from "../response/api-response.js";
import { validate } from "../validation/common.js";
import {
  productInput,
  productParams,
  productQuery,
  productUpdateInput,
  variantInput,
  variantParams,
  variantUpdateInput,
} from "../validation/catalog.js";

export async function createProductController(req, res) {
  const data = validate(productInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "Product created successfully",
    data: await createProduct(req.tenantId, data, req.userId),
  });
}

export async function listProductsController(req, res) {
  const pagination = validate(productQuery, req.query);
  const result = await listProducts(req.tenantId, pagination);
  return sendSuccess(res, {
    message: "Products retrieved successfully",
    data: result.items,
    pagination: result.pagination,
  });
}

export async function getProductController(req, res) {
  const { productId } = validate(productParams, req.params);
  return sendSuccess(res, {
    message: "Product retrieved successfully",
    data: await getProduct(req.tenantId, productId),
  });
}

export async function updateProductController(req, res) {
  const { productId } = validate(productParams, req.params);
  const input = validate(productUpdateInput, req.body);
  return sendSuccess(res, {
    message: "Product updated successfully",
    data: await updateProduct(req.tenantId, productId, input, req.userId),
  });
}

export async function archiveProductController(req, res) {
  const { productId } = validate(productParams, req.params);
  await archiveProduct(req.tenantId, productId, req.userId);
  return res.status(204).send();
}

export async function createVariantController(req, res) {
  const { productId } = validate(productParams, req.params);
  const input = validate(variantInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "Variant created successfully",
    data: await createVariant(req.tenantId, productId, input, req.userId),
  });
}

export async function listVariantsController(req, res) {
  const { productId } = validate(productParams, req.params);
  return sendSuccess(res, {
    message: "Variants retrieved successfully",
    data: await listVariants(req.tenantId, productId),
  });
}

export async function getVariantController(req, res) {
  const { productId, variantId } = validate(variantParams, req.params);
  return sendSuccess(res, {
    message: "Variant retrieved successfully",
    data: await getVariant(req.tenantId, productId, variantId),
  });
}

export async function updateVariantController(req, res) {
  const { productId, variantId } = validate(variantParams, req.params);
  const input = validate(variantUpdateInput, req.body);
  return sendSuccess(res, {
    message: "Variant updated successfully",
    data: await updateVariant(
      req.tenantId,
      productId,
      variantId,
      input,
      req.userId,
    ),
  });
}

export async function archiveVariantController(req, res) {
  const { productId, variantId } = validate(variantParams, req.params);
  await archiveVariant(req.tenantId, productId, variantId, req.userId);
  return res.status(204).send();
}
