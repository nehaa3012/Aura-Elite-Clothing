import { z } from "zod";

const nodeEnvSchema = z
  .enum(["development", "test", "staging", "production"])
  .default("development");
const logLevelSchema = z
  .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
  .default("info");

export const apiEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    LOG_LEVEL: logLevelSchema,
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    STOREFRONT_URL: z.url().default("http://localhost:3000"),
    ADMIN_URL: z.url().default("http://localhost:3001"),
    API_URL: z.url().default("http://localhost:4000"),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    AUTH_SECRET: z.string().min(32),
    SESSION_SECRET: z.string().min(32),
    MFA_ENCRYPTION_KEY: z.string().min(32),
    REVALIDATION_SECRET: z.string().min(32),
    PAYMENT_PROVIDER: z.enum(["razorpay", "mock"]).default("mock"),
    SHIPPING_PROVIDER: z.enum(["shiprocket", "manual", "mock"]).default("mock"),
    EMAIL_PROVIDER: z.enum(["resend", "smtp"]).default("smtp"),
    SENTRY_DSN: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production") {
      if (env.PAYMENT_PROVIDER === "mock") {
        ctx.addIssue({
          code: "custom",
          path: ["PAYMENT_PROVIDER"],
          message: "Mock payment adapter is forbidden when NODE_ENV=production.",
        });
      }
      if (env.SHIPPING_PROVIDER === "mock") {
        ctx.addIssue({
          code: "custom",
          path: ["SHIPPING_PROVIDER"],
          message: "Mock shipping adapter is forbidden when NODE_ENV=production.",
        });
      }
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export const workerEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    LOG_LEVEL: logLevelSchema,
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    PAYMENT_PROVIDER: z.enum(["razorpay", "mock"]).default("mock"),
    SHIPPING_PROVIDER: z.enum(["shiprocket", "manual", "mock"]).default("mock"),
    EMAIL_PROVIDER: z.enum(["resend", "smtp"]).default("smtp"),
    OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(250).max(30000).default(1000),
    SENTRY_DSN: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production") {
      if (env.PAYMENT_PROVIDER === "mock") {
        ctx.addIssue({
          code: "custom",
          path: ["PAYMENT_PROVIDER"],
          message: "Mock payment adapter is forbidden when NODE_ENV=production.",
        });
      }
      if (env.SHIPPING_PROVIDER === "mock") {
        ctx.addIssue({
          code: "custom",
          path: ["SHIPPING_PROVIDER"],
          message: "Mock shipping adapter is forbidden when NODE_ENV=production.",
        });
      }
    }
  });

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

function formatEnvErrors(error: z.ZodError): string {
  return JSON.stringify(z.treeifyError(error), null, 2);
}

export function loadApiEnv(raw: Record<string, string | undefined> = process.env): ApiEnv {
  const parsed = apiEnvSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid API environment configuration:\n${formatEnvErrors(parsed.error)}`);
  }
  return parsed.data;
}

export function loadWorkerEnv(raw: Record<string, string | undefined> = process.env): WorkerEnv {
  const parsed = workerEnvSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid Worker environment configuration:\n${formatEnvErrors(parsed.error)}`);
  }
  return parsed.data;
}
