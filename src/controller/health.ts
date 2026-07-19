import type { Request, Response } from "express";

import { sendError, sendSuccess } from "../response/api-response";
import type { ReadinessResult } from "../service/health";

const service = { service: "multi-tenant-inventory" };

export function legacyHealthController(_req: Request, res: Response) {
  return sendSuccess(res, {
    message: "API is ready",
    data: service,
  });
}

export function livenessController(_req: Request, res: Response) {
  return sendSuccess(res, {
    message: "API is live",
    data: service,
  });
}

export function createReadinessController(
  readinessProbe: () => Promise<ReadinessResult>,
) {
  return async function readinessController(_req: Request, res: Response) {
    const readiness = await readinessProbe();
    if (!readiness.ready) {
      return sendError(res, {
        status: 503,
        message: "Service unavailable",
      });
    }

    return sendSuccess(res, {
      message: "API is ready",
      data: service,
    });
  };
}
