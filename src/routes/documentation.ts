import { Router } from "express";
import express from "express";
import { getAbsoluteFSPath } from "swagger-ui-dist";
import {
  openApiController,
  swaggerInitializerController,
  swaggerController,
} from "../controller/documentation.js";

export const documentationRouter = Router();

documentationRouter.use("/docs-assets", express.static(getAbsoluteFSPath()));
documentationRouter.get("/openapi.json", openApiController);
documentationRouter.get("/docs", swaggerController);
documentationRouter.get(
  "/docs/swagger-initializer.js",
  swaggerInitializerController,
);
