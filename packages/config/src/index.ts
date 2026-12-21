import { z } from "zod";

const nodeEnvSchema = z
  .enum(["development", "test", "staging", "production"])
  .default("development");
const logLevelSchema = z
  .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
  .default("info");

type EnvValues = Record<string, unknown>;

// Matches the sample values shipped in .env.example and docker-compose.yml.
const SAMPLE_VALUE_PATTERN = /local[-_]dev|change-me|minioadmin/i;
const SECRET_KEYS = [
  "DATABASE_URL",
  "CUSTOMER_AUTH_SECRET",
  "OUTBOX_ENCRYPTION_KEY",
  "REVALIDATION_SECRET",
  "S3_ACCESS_KEY",
  "S3_SECRET_KEY",
];

const s3EnvFields = {
  S3_ENDPOINT: z
    .union([z.literal(""), z.url()])
    .optional()
    .transform((u) => (u ? u.replace(/\/+$/, "") : undefined)),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_PRIVATE_BUCKET: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_PUBLIC_BASE_URL: z.url().transform((u) => u.replace(/\/+$/, "")),
};

export interface VersionedSecret {
  version: number;
  value: string;
}

const versionedSecretListSchema = z
  .string()
  .min(1)
  .transform((raw, ctx): VersionedSecret[] => {
    const entries = raw
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);

    if (entries.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "STAFF_AUTH_SECRET must contain at least one <version>:<secret> entry.",
      });
      return z.NEVER;
    }

    const parsed: VersionedSecret[] = [];
    const seenVersions = new Set<number>();

    for (const entry of entries) {
      const sep = entry.indexOf(":");
      if (sep <= 0) {
        ctx.addIssue({
          code: "custom",
          message: "Each STAFF_AUTH_SECRET entry must use <version>:<secret> format.",
        });
        return z.NEVER;
      }

      const rawVersion = entry.slice(0, sep).trim();
      const value = entry.slice(sep + 1).trim();

      if (!/^\d+$/.test(rawVersion)) {
        ctx.addIssue({
          code: "custom",
          message: `Invalid STAFF_AUTH_SECRET version "${rawVersion}". Must be a non-negative integer.`,
        });
        return z.NEVER;
      }

      const version = Number(rawVersion);
      if (!Number.isSafeInteger(version)) {
        ctx.addIssue({
          code: "custom",
          message: `Invalid STAFF_AUTH_SECRET version "${rawVersion}". Must be a safe non-negative integer.`,
        });
        return z.NEVER;
      }
      if (seenVersions.has(version)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate STAFF_AUTH_SECRET version ${version}. Versions must be unique.`,
        });
        return z.NEVER;
      }
      if (value.length < 32) {
        ctx.addIssue({
          code: "custom",
          message: `STAFF_AUTH_SECRET version ${version} must be at least 32 characters.`,
        });
        return z.NEVER;
      }

      seenVersions.add(version);
      parsed.push({ version, value });
    }

    return parsed.sort((a, b) => b.version - a.version);
  });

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

    const staffSecrets = env["STAFF_AUTH_SECRET"];
    if (Array.isArray(staffSecrets)) {
      for (const item of staffSecrets as VersionedSecret[]) {
        if (typeof item?.value === "string" && SAMPLE_VALUE_PATTERN.test(item.value)) {
          ctx.addIssue({
            code: "custom",
            path: ["STAFF_AUTH_SECRET"],
            message: `STAFF_AUTH_SECRET version ${item.version} still uses the sample value from .env.example.`,
          });
        }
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
  if (
    typeof env["S3_BUCKET"] === "string" &&
    typeof env["S3_PRIVATE_BUCKET"] === "string" &&
    env["S3_BUCKET"] === env["S3_PRIVATE_BUCKET"]
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["S3_PRIVATE_BUCKET"],
      message: "S3_PRIVATE_BUCKET and S3_BUCKET must be different buckets.",
    });
  }
}

export const apiEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    LOG_LEVEL: logLevelSchema,
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
    STOREFRONT_URL: z
      .url()
      .default("http://localhost:3000")
      .transform((u) => u.replace(/\/+$/, "")),
    ADMIN_URL: z
      .url()
      .default("http://localhost:3001")
      .transform((u) => u.replace(/\/+$/, "")),
    API_URL: z
      .url()
      .default("http://localhost:4000")
      .transform((u) => u.replace(/\/+$/, "")),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    CUSTOMER_AUTH_SECRET: z.string().min(32),
    STAFF_AUTH_SECRET: versionedSecretListSchema,
    OUTBOX_ENCRYPTION_KEY: z.string().min(32),
    REVALIDATION_SECRET: z.string().min(32),
    ...s3EnvFields,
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

    const seen = new Map<string, string>();
    const registerSecret = (label: string, value: string): void => {
      const existing = seen.get(value);
      if (existing) {
        ctx.addIssue({
          code: "custom",
          path: [label],
          message: `${label} and ${existing} must be different.`,
        });
      } else {
        seen.set(value, label);
      }
    };

    registerSecret("CUSTOMER_AUTH_SECRET", env.CUSTOMER_AUTH_SECRET);
    registerSecret("OUTBOX_ENCRYPTION_KEY", env.OUTBOX_ENCRYPTION_KEY);
    registerSecret("REVALIDATION_SECRET", env.REVALIDATION_SECRET);
    for (const entry of env.STAFF_AUTH_SECRET) {
      registerSecret(`STAFF_AUTH_SECRET (v${entry.version})`, entry.value);
    }

    if (env.STOREFRONT_URL === env.ADMIN_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_URL"],
        message: "ADMIN_URL and STOREFRONT_URL must be different origins.",
      });
    }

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
    OUTBOX_ENCRYPTION_KEY: z.string().min(32),
    ...s3EnvFields,
    PAYMENT_PROVIDER: z.enum(["razorpay", "mock"]).default("mock"),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    SHIPPING_PROVIDER: z.enum(["shiprocket", "manual", "mock"]).default("mock"),
    SHIPROCKET_EMAIL: z.string().optional(),
    SHIPROCKET_PASSWORD: z.string().optional(),
    EMAIL_PROVIDER: z.enum(["resend", "smtp"]).default("smtp"),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    EMAIL_FROM: z.string().min(1).default("Aura Elite Clothing <no-reply@auraelite.local>"),
    RESEND_API_KEY: z.string().optional(),
    OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(250).max(30000).default(1000),
    SENTRY_DSN: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    checkDeploymentSafety(env, ctx);
    if (env.EMAIL_PROVIDER === "smtp") {
      requireValues(env, ["SMTP_HOST"], "EMAIL_PROVIDER=smtp", ctx);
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
