import { z } from "zod";

export const apiErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "MFA_REQUIRED",
  "FORBIDDEN",
  "CSRF_INVALID",
  "NOT_FOUND",
  "CONFLICT",
  "PRICE_CHANGED",
  "INSUFFICIENT_STOCK",
  "INVALID_STATE_TRANSITION",
  "IDEMPOTENCY_KEY_CONFLICT",
  "COUPON_INVALID",
  "RETURN_WINDOW_EXPIRED",
  "RATE_LIMITED",
  "PROVIDER_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
    details: z.unknown().optional(),
    requestId: z.string().min(1),
  }),
});

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;

export const healthLiveResponseSchema = z.strictObject({
  status: z.literal("ok"),
  service: z.string(),
  timestamp: z.string(),
});

export type HealthLiveResponse = z.infer<typeof healthLiveResponseSchema>;

export const dependencyCheckSchema = z.strictObject({
  status: z.enum(["ok", "error"]),
  latencyMs: z.number().int().nonnegative(),
  error: z.string().optional(),
});

export const healthReadyResponseSchema = z.strictObject({
  status: z.enum(["ready", "degraded"]),
  service: z.string(),
  timestamp: z.string(),
  checks: z.strictObject({
    database: dependencyCheckSchema,
    redis: dependencyCheckSchema,
  }),
});

export type HealthReadyResponse = z.infer<typeof healthReadyResponseSchema>;

export const paginationQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const uuidSchema = z.uuid();

export const paiseSchema = z.number().int().nonnegative();
