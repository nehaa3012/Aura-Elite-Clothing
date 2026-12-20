import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { meResponseSchema } from "./auth/index.js";
import {
  apiErrorResponseSchema,
  healthLiveResponseSchema,
  healthReadyResponseSchema,
} from "./common/index.js";

/** Builds the OpenAPI 3.1 document from the Zod contracts. Register each new endpoint here. */
export function createOpenApiDocument(): ReturnType<OpenApiGeneratorV31["generateDocument"]> {
  const registry = new OpenAPIRegistry();

  registry.registerPath({
    method: "get",
    path: "/health/live",
    responses: {
      200: {
        description: "Process is running",
        content: { "application/json": { schema: healthLiveResponseSchema } },
      },
    },
  });

  const readyContent = { "application/json": { schema: healthReadyResponseSchema } };
  registry.registerPath({
    method: "get",
    path: "/health/ready",
    responses: {
      200: { description: "All dependencies are reachable", content: readyContent },
      503: { description: "At least one dependency is unavailable", content: readyContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/me",
    responses: {
      200: {
        description: "Authenticated customer profile",
        content: { "application/json": { schema: meResponseSchema } },
      },
      401: {
        description: "Customer is not authenticated",
        content: { "application/json": { schema: apiErrorResponseSchema } },
      },
    },
  });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: { title: "Aura Elite Clothing API", version: "1.0.0" },
    servers: [{ url: "/api/v1" }],
  });
}
