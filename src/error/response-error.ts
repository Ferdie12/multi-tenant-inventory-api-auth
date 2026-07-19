export class HttpError extends Error {
  readonly status: number;
  readonly details?: string[];
  readonly code?: string;

  constructor(status: number, message: string, details?: string[], code?: string) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

import type { Request, Response, NextFunction } from "express";

export function routeNotFound(_req: Request, res: Response) {
  return sendError(res, { status: 404, message: "Route not found" });
}

export function handleError(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  const knownError = error instanceof Error ? error as Error & { code?: string; status?: number; details?: string[] } : undefined;
  if (knownError?.code === "P2002") {
    return sendError(res, {
      status: 409,
      message: "A resource with that SKU or code already exists",
    });
  }

  const status = knownError?.status ?? 500;
  return sendError(res, {
    status,
    message: status === 500 ? "Internal server error" : knownError?.message ?? "Request failed",
    code: status === 500 ? undefined : knownError?.code,
    errors: knownError?.details,
  });
}
import { sendError } from "../response/api-response.js";
