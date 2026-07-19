import type { Response } from "express";

type SuccessOptions<T> = {
  status?: number;
  message: string;
  data: T;
  pagination?: unknown;
};

export function sendSuccess<T>(res: Response, { status = 200, message, data, pagination }: SuccessOptions<T>) {
  return res.status(status).json({
    status: "ok",
    message,
    data,
    ...(pagination ? { pagination } : {}),
  });
}

type ErrorOptions = { status: number; message: string; code?: string; errors?: string[] };

export function sendError(res: Response, { status, message, code, errors }: ErrorOptions) {
  return res.status(status).json({
    status: "error",
    message,
    ...(code && /^([A-Z][A-Z0-9_]+)$/.test(code) ? { code } : {}),
    ...(errors ? { errors } : {}),
  });
}
