import { openApiDocument, swaggerHtml } from "../openapi.js";

export function openApiController(_req, res) {
  return res.json(openApiDocument);
}

export function swaggerController(_req, res) {
  return res.type("html").send(swaggerHtml);
}

export function swaggerInitializerController(_req, res) {
  return res
    .type("application/javascript")
    .send(
      "window.ui = SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui' });",
    );
}
