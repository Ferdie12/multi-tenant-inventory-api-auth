import {
  createProduct,
  createVariant,
  listProducts
} from "../service/catalog.js";
import { validate } from "../validation/common.js";
import {
  productInput,
  productParams,
  productQuery,
  variantInput
} from "../validation/catalog.js";
import { sendSuccess } from "../response/api-response.js";

export async function createProductController(req, res) {
  const data = validate(productInput, req.body);
  return sendSuccess(res, {
    status: 201,
    message: "Product created successfully",
    data: await createProduct(req.tenantId, data)
  });
}

export async function listProductsController(req, res) {
  const pagination = validate(productQuery, req.query);
  const result = await listProducts(req.tenantId, pagination);
  return sendSuccess(res, {
    message: "Products retrieved successfully",
    data: result.items,
    pagination: result.pagination
  });
}

export async function createVariantController(req, res) {
  const { productId } = validate(productParams, req.params);
  const input = validate(variantInput, req.body);
  const variant = await createVariant(req.tenantId, productId, input);
  return sendSuccess(res, {
    status: 201,
    message: "Variant created successfully",
    data: variant
  });
}
