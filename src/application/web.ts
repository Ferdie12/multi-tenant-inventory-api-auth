import express, { type RequestHandler } from "express";
import helmet from "helmet";

import { routeNotFound, handleError } from "../error/response-error";
import { catalogRouter } from "../routes/catalog";
import { inventoryRouter } from "../routes/inventory";
import { createRateLimiter } from "../middleware/rate-limit";
import { createAuthRouter } from "../routes/auth";
import { assertAuthConfiguration } from "../security/access-token";
import { memberRouter } from "../routes/member";
import { documentationRouter } from "../routes/documentation";
import { trustProxyHops } from "./runtime-config";
import { healthRouter } from "../routes/health";

export type AppOptions = {
  authRouter?: ReturnType<typeof createAuthRouter>;
  healthRouter?: typeof healthRouter;
  rateLimiter?: RequestHandler;
};

export function createApp(options: AppOptions = {}) {
  assertAuthConfiguration();
  const app = express();
  const proxyHops = trustProxyHops();

  app.disable("x-powered-by");
  if (proxyHops > 0) app.set("trust proxy", proxyHops);
  app.use(helmet());
  app.use(options.healthRouter ?? healthRouter);
  app.use(options.rateLimiter ?? createRateLimiter());
  app.use(express.json({ limit: "1mb" }));
  app.use(documentationRouter);
  app.use(options.authRouter ?? createAuthRouter());
  app.use(memberRouter);
  app.use(catalogRouter);
  app.use(inventoryRouter);
  app.use(routeNotFound);
  app.use(handleError);

  return app;
}
