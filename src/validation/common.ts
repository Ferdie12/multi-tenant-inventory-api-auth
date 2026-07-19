import Joi from "joi";

import { HttpError } from "../error/response-error";

export const paginationInput = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(50)
});

export const searchInput = Joi.string().trim().max(200).allow("").optional();

export function buildPagination(page: number, limit: number, totalItems: number) {
  const totalPages = Math.ceil(totalItems / limit);
  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0
  };
}

export function validate<T = unknown>(schema: Joi.AnySchema, value: unknown): T {
  const result = schema.validate(value, { abortEarly: false });
  if (result.error) {
    throw new HttpError(
      400,
      "Request validation failed",
      result.error.details.map((detail: Joi.ValidationErrorItem) => detail.message)
    );
  }
  return result.value;
}
