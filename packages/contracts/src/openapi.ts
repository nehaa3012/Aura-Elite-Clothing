import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { meResponseSchema } from "./auth/index.js";
import {
  apiErrorResponseSchema,
  healthLiveResponseSchema,
  healthReadyResponseSchema,
  uuidSchema,
} from "./common/index.js";
import {
  adminMeResponseSchema,
  auditLogsPageSchema,
  auditLogsQuerySchema,
  createStaffBodySchema,
  createStaffResponseSchema,
  staffSummarySchema,
  updateStaffBodySchema,
} from "./staff/index.js";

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

  const errorContent = { "application/json": { schema: apiErrorResponseSchema } };

  registry.registerPath({
    method: "get",
    path: "/me",
    responses: {
      200: {
        description: "Authenticated customer profile",
        content: { "application/json": { schema: meResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/me",
    responses: {
      200: {
        description: "Authenticated admin profile",
        content: { "application/json": { schema: adminMeResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
      403: { description: "MFA enrolment required", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/staff",
    responses: {
      200: {
        description: "List admin accounts",
        content: {
          "application/json": { schema: z.strictObject({ items: z.array(staffSummarySchema) }) },
        },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/staff",
    request: {
      body: { content: { "application/json": { schema: createStaffBodySchema } } },
    },
    responses: {
      201: {
        description: "Admin created and set-password invite queued",
        content: { "application/json": { schema: createStaffResponseSchema } },
      },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      409: { description: "Duplicate email", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/staff/{id}",
    request: {
      params: z.object({ id: uuidSchema }),
      body: { content: { "application/json": { schema: updateStaffBodySchema } } },
    },
    responses: {
      200: {
        description: "Updated admin account",
        content: { "application/json": { schema: staffSummarySchema } },
      },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      409: { description: "Cannot disable last active admin", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/staff/{id}/reset-mfa",
    request: {
      params: z.object({ id: uuidSchema }),
    },
    responses: {
      204: { description: "MFA reset and notification queued" },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      404: { description: "Staff member not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/audit-logs",
    request: {
      query: auditLogsQuerySchema,
    },
    responses: {
      200: {
        description: "Cursor-paginated audit logs (newest first)",
        content: { "application/json": { schema: auditLogsPageSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: { title: "Aura Elite Clothing API", version: "1.0.0" },
    servers: [{ url: "/api/v1" }],
  });
}
