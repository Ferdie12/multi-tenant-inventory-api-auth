import Joi from "joi";

import { variantSchemaInput } from "./variant.js";
import { paginationInput } from "./common.js";

export const productInput = Joi.object({
  name: Joi.string().trim().min(1).max(200).required(),
  sku: Joi.string().trim().min(1).max(100).required(),
  variantSchema: variantSchemaInput,
});

export const productUpdateInput = Joi.object({
  name: Joi.string().trim().min(1).max(200),
  sku: Joi.string().trim().min(1).max(100),
  variantSchema: variantSchemaInput.optional(),
  version: Joi.number().integer().min(1).required(),
}).or("name", "sku", "variantSchema");

export const variantInput = Joi.object({
  sku: Joi.string().trim().min(1).max(100).required(),
  attributes: Joi.object().required(),
});

export const variantUpdateInput = Joi.object({
  sku: Joi.string().trim().min(1).max(100),
  attributes: Joi.object(),
  version: Joi.number().integer().min(1).required(),
}).or("sku", "attributes");

export const productParams = Joi.object({
  productId: Joi.string().guid({ version: "uuidv4" }).required(),
});

export const variantParams = productParams.keys({
  variantId: Joi.string().guid({ version: "uuidv4" }).required(),
});

export const productQuery = paginationInput;
