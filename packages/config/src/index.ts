import { z } from "zod";

const nodeEnvSchema = z
  .enum(["development", "test", "staging", "production"])
  .default("development");
const logLevelSchema = z
  .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
  .default("info");

type EnvValues = Record<string, unknown>;

// Matches the sample values shipped in .env.example and docker-compose.yml.
const SAMPLE_VALUE_PATTERN = /local[-_]dev|change-me/i;
const SECRET_KEYS = [
  "DATABASE_URL",
  "AUTH_SECRET",
  "SESSION_SECRET",
  "MFA_ENCRYPTION_KEY",
  "REVALIDATION_SECRET",
];

function requireValues(
  env: EnvValues,
  keys: readonly string[],
  reason: string,
  ctx: z.RefinementCtx,
): void {
  for (const key of keys) {
    const value = env[key];
    if (typeof value !== "string" || value.trim() === "") {
      ctx.addIssue({ code: "custom", path: [key], message: `${key} is required when ${reason}.` });
    }
  }
}

function checkDeploymentSafety(env: EnvValues, ctx: z.RefinementCtx): void {
  if (env["NODE_ENV"] === "production") {
    for (const [key, label] of [
      ["PAYMENT_PROVIDER", "payment"],
      ["SHIPPING_PROVIDER", "shipping"],
    ] as const) {
      if (env[key] === "mock") {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `Mock ${label} adapter is forbidden when NODE_ENV=production.`,
        });
      }
    }
  }

  if (env["NODE_ENV"] === "production" || env["NODE_ENV"] === "staging") {
    for (const key of SECRET_KEYS) {
      const value = env[key];
      if (typeof value === "string" && SAMPLE_VALUE_PATTERN.test(value)) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${key} still uses the sample value from .env.example.`,
        });
      }
    }
  }

  if (env["PAYMENT_PROVIDER"] === "razorpay") {
    requireValues(
      env,
      ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"],
      "PAYMENT_PROVIDER=razorpay",
      ctx,
    );
  }
  if (env["SHIPPING_PROVIDER"] === "shiprocket") {
    requireValues(
      env,
      ["SHIPROCKET_EMAIL", "SHIPROCKET_PASSWORD"],
      "SHIPPING_PROVIDER=shiprocket",
      ctx,
    );
  }
  if (env["EMAIL_PROVIDER"] === "resend") {
    requireValues(env, ["RESEND_API_KEY"], "EMAIL_PROVIDER=resend", ctx);
  }
}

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
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    SHIPPING_PROVIDER: z.enum(["shiprocket", "manual", "mock"]).default("mock"),
    SHIPROCKET_EMAIL: z.string().optional(),
    SHIPROCKET_PASSWORD: z.string().optional(),
    SHIPROCKET_WEBHOOK_TOKEN: z.string().optional(),
    EMAIL_PROVIDER: z.enum(["resend", "smtp"]).default("smtp"),
    RESEND_API_KEY: z.string().optional(),
    SENTRY_DSN: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    checkDeploymentSafety(env, ctx);
    if (env.PAYMENT_PROVIDER === "razorpay") {
      requireValues(env, ["RAZORPAY_WEBHOOK_SECRET"], "PAYMENT_PROVIDER=razorpay", ctx);
    }
    if (env.SHIPPING_PROVIDER === "shiprocket") {
      requireValues(env, ["SHIPROCKET_WEBHOOK_TOKEN"], "SHIPPING_PROVIDER=shiprocket", ctx);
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
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    SHIPPING_PROVIDER: z.enum(["shiprocket", "manual", "mock"]).default("mock"),
    SHIPROCKET_EMAIL: z.string().optional(),
    SHIPROCKET_PASSWORD: z.string().optional(),
    EMAIL_PROVIDER: z.enum(["resend", "smtp"]).default("smtp"),
    RESEND_API_KEY: z.string().optional(),
    OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(250).max(30000).default(1000),
    SENTRY_DSN: z.string().optional(),
  })
  .superRefine(checkDeploymentSafety);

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
