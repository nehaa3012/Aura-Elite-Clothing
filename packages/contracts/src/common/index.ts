import { z } from "zod";

export const apiErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "INVALID_CREDENTIALS",
  "EMAIL_NOT_VERIFIED",
  "INVALID_TOKEN",
  "INVALID_MFA_CODE",
  "MFA_CODE_REUSED",
  "MFA_ENROLMENT_REQUIRED",
  "MFA_STEP_UP_REQUIRED",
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
  "PUBLISH_INCOMPLETE",
  "MEDIA_INVALID",
  "MEDIA_NOT_READY",
  "POSTER_REQUIRED",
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
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const uuidSchema = z.uuid();

export const paiseSchema = z.number().int().nonnegative();

export const currencyCodeSchema = z.literal("INR");

export const isoDateTimeSchema = z.iso.datetime({ offset: true });

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Color must be a 6-digit hex code.");

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(220)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case.");

export const httpUrlSchema = z.url().refine(
  (value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === "https:" || protocol === "http:";
    } catch {
      return false;
    }
  },
  { message: "URL must use http or https protocol." },
);

export const booleanQuerySchema = z.enum(["true", "false"]).transform((value) => value === "true");
