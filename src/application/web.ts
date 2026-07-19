import express from "express";
import helmet from "helmet";

import { routeNotFound, handleError } from "../error/response-error.js";
import { sendSuccess } from "../response/api-response.js";
import { catalogRouter } from "../routes/catalog.js";
import { inventoryRouter } from "../routes/inventory.js";
import { createRateLimiter } from "../middleware/rate-limit.js";
import { authRouter } from "../routes/auth.js";
import { assertAuthConfiguration } from "../security/access-token.js";
import { memberRouter } from "../routes/member.js";
import { documentationRouter } from "../routes/documentation.js";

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
