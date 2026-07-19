export type StringVariantRule = {
  type: "string";
  required?: boolean;
  values?: string[];
};

export type NumberVariantRule = {
  type: "number";
  required?: boolean;
  min?: number;
  max?: number;
};

export type BooleanVariantRule = {
  type: "boolean";
  required?: boolean;
};

export type VariantRule =
  StringVariantRule | NumberVariantRule | BooleanVariantRule;
export type VariantSchema = Record<string, VariantRule>;

export type ApiSuccess<T> = { status: "ok"; message: string; data: T };
export type ApiError = {
  status: "error";
  code?: string;
  message: string;
  errors?: string[];
};

export type Pagination = {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};
