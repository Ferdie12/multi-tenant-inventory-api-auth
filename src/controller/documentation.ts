import { openApiDocument, swaggerHtml } from "../openapi.js";
import type { Request, Response } from "express";

export function openApiController(_req: Request, res: Response) {
  return res.json(openApiDocument);
}

export function swaggerController(_req: Request, res: Response) {
  return res.type("html").send(swaggerHtml);
}

export function swaggerInitializerController(_req: Request, res: Response) {
  return res
    .type("application/javascript")
    .send(
      "window.ui = SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui' });",
    );
}
