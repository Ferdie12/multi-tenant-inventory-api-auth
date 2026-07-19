import express from "express";
import helmet from "helmet";

import { routeNotFound, handleError } from "../error/response-error";
import { sendSuccess } from "../response/api-response";
import { catalogRouter } from "../routes/catalog";
import { inventoryRouter } from "../routes/inventory";
import { createRateLimiter } from "../middleware/rate-limit";
import { authRouter } from "../routes/auth";
import { assertAuthConfiguration } from "../security/access-token";
import { memberRouter } from "../routes/member";
import { documentationRouter } from "../routes/documentation";

export function createApp() {
  assertAuthConfiguration();
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(createRateLimiter());
  app.use(express.json({ limit: "1mb" }));
  app.get("/health", (_req, res) =>
    sendSuccess(res, {
      message: "API is ready",
      data: { service: "multi-tenant-inventory" },
    }),
  );
  app.use(documentationRouter);
  app.use(authRouter);
  app.use(memberRouter);
  app.use(catalogRouter);
  app.use(inventoryRouter);
  app.use(routeNotFound);
  app.use(handleError);

  return app;
}
