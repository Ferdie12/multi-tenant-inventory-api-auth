import { Router } from "express";

import {
  createReadinessController,
  legacyHealthController,
  livenessController,
} from "../controller/health";
import { checkReadiness, type HealthDependencies } from "../service/health";

export type HealthRouterOptions = {
  dependencies?: HealthDependencies;
  timeoutMs?: number;
};

export function createHealthRouter(options: HealthRouterOptions = {}) {
  const router = Router();
  const readinessProbe = () =>
    checkReadiness(options.dependencies, options.timeoutMs);

  router.get("/health", legacyHealthController);
  router.get("/health/live", livenessController);
  router.get("/health/ready", createReadinessController(readinessProbe));

  return router;
}

export const healthRouter = createHealthRouter();
