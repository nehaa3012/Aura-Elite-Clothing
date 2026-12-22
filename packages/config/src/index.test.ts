import { describe, expect, it } from "vitest";
import { loadApiEnv, loadWorkerEnv } from "./index.js";

const validS3Base = {
  S3_REGION: "auto",
  S3_BUCKET: "aura-elite-media",
  S3_PRIVATE_BUCKET: "aura-elite-private",
  S3_ACCESS_KEY: "test-access-key",
  S3_SECRET_KEY: "test-secret-key",
  S3_PUBLIC_BASE_URL: "https://cdn.auraelite.in",
};

const validApiBase = {
  DATABASE_URL: "postgresql://aura:aura@localhost:5432/aura_elite",
  REDIS_URL: "redis://localhost:6379",
  CUSTOMER_AUTH_SECRET: "a".repeat(32),
  STAFF_AUTH_SECRET: `1:${"b".repeat(32)}`,
  OUTBOX_ENCRYPTION_KEY: "c".repeat(32),
  REVALIDATION_SECRET: "d".repeat(32),
  ...validS3Base,
};

const validWorkerBase = {
  DATABASE_URL: "postgresql://aura:aura@localhost:5432/aura_elite",
  REDIS_URL: "redis://localhost:6379",
  OUTBOX_ENCRYPTION_KEY: "c".repeat(32),
  EMAIL_PROVIDER: "smtp",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1025",
  EMAIL_FROM: "Aura Elite Clothing <no-reply@auraelite.local>",
  ...validS3Base,
};

const providerCredentials = {
  PAYMENT_PROVIDER: "razorpay",
  RAZORPAY_KEY_ID: "key",
  RAZORPAY_KEY_SECRET: "secret",
  RAZORPAY_WEBHOOK_SECRET: "webhook",
  SHIPPING_PROVIDER: "shiprocket",
  SHIPROCKET_EMAIL: "ops@example.com",
  SHIPROCKET_PASSWORD: "password",
  SHIPROCKET_WEBHOOK_TOKEN: "token",
  EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: "key",
};

describe("env validation", () => {
  it("allows mock adapters in development/test", () => {
    const env = loadApiEnv({ ...validApiBase, NODE_ENV: "development", PAYMENT_PROVIDER: "mock" });
    expect(env.PAYMENT_PROVIDER).toBe("mock");
    expect(env.TRUST_PROXY_HOPS).toBe(0);
  });

  it("crashes if mock payment or shipping adapters are enabled in production", () => {
    expect(() =>
      loadApiEnv({ ...validApiBase, NODE_ENV: "production", PAYMENT_PROVIDER: "mock" }),
    ).toThrow(/Mock payment adapter is forbidden/);

    expect(() =>
      loadWorkerEnv({ ...validWorkerBase, NODE_ENV: "production", SHIPPING_PROVIDER: "mock" }),
    ).toThrow(/Mock shipping adapter is forbidden/);
  });

  it("allows production config with real provider selections", () => {
    const env = loadApiEnv({
      ...validApiBase,
      NODE_ENV: "production",
      ...providerCredentials,
    });
    expect(env.PAYMENT_PROVIDER).toBe("razorpay");
  });

  it("rejects a selected provider whose credentials are missing or blank", () => {
    for (const key of [
      "RAZORPAY_KEY_ID",
      "RAZORPAY_KEY_SECRET",
      "RAZORPAY_WEBHOOK_SECRET",
      "SHIPROCKET_EMAIL",
      "SHIPROCKET_PASSWORD",
      "SHIPROCKET_WEBHOOK_TOKEN",
      "RESEND_API_KEY",
    ]) {
      expect(() => loadApiEnv({ ...validApiBase, ...providerCredentials, [key]: "" })).toThrow(
        `${key} is required`,
      );
    }
    expect(() => loadWorkerEnv({ ...validWorkerBase, PAYMENT_PROVIDER: "razorpay" })).toThrow(
      "RAZORPAY_KEY_ID is required",
    );
    expect(() =>
      loadWorkerEnv({ ...validWorkerBase, EMAIL_PROVIDER: "smtp", SMTP_HOST: "" }),
    ).toThrow("SMTP_HOST is required");
  });

  it("parses versioned STAFF_AUTH_SECRET newest first and rejects invalid formats", () => {
    const oldVal = "x".repeat(32);
    const newVal = "y".repeat(32);
    const env = loadApiEnv({
      ...validApiBase,
      STAFF_AUTH_SECRET: `1:${oldVal},2:${newVal}`,
    });
    expect(env.STAFF_AUTH_SECRET).toEqual([
      { version: 2, value: newVal },
      { version: 1, value: oldVal },
    ]);

    expect(() => loadApiEnv({ ...validApiBase, STAFF_AUTH_SECRET: "z".repeat(32) })).toThrow();
    expect(() =>
      loadApiEnv({ ...validApiBase, STAFF_AUTH_SECRET: `1:${oldVal},1:${newVal}` }),
    ).toThrow(/duplicate|repeated/i);
    expect(() => loadApiEnv({ ...validApiBase, STAFF_AUTH_SECRET: "1:short" })).toThrow();
  });

  it("rejects reused values across customer, outbox, and any staff secret version", () => {
    const shared = "s".repeat(32);
    expect(() =>
      loadApiEnv({
        ...validApiBase,
        CUSTOMER_AUTH_SECRET: shared,
        OUTBOX_ENCRYPTION_KEY: shared,
      }),
    ).toThrow(/must be different/);

    expect(() =>
      loadApiEnv({
        ...validApiBase,
        CUSTOMER_AUTH_SECRET: shared,
        STAFF_AUTH_SECRET: `2:${"n".repeat(32)},1:${shared}`,
      }),
    ).toThrow(/must be different/);

    expect(() =>
      loadApiEnv({
        ...validApiBase,
        OUTBOX_ENCRYPTION_KEY: shared,
        STAFF_AUTH_SECRET: `1:${shared}`,
      }),
    ).toThrow(/must be different/);
  });

  it("rejects .env.example sample secrets outside local development, including every staff version", () => {
    const sampleCust = { CUSTOMER_AUTH_SECRET: "local-dev-customer-auth-secret-change-me-32" };
    const sampleOutbox = { OUTBOX_ENCRYPTION_KEY: "local-dev-outbox-encryption-key-change-me-32" };
    const sampleOldStaff = {
      STAFF_AUTH_SECRET: `2:${"n".repeat(32)},1:local-dev-staff-auth-secret-change-me-32`,
    };

    for (const sample of [sampleCust, sampleOutbox, sampleOldStaff]) {
      const deployed = { ...validApiBase, ...providerCredentials, ...sample };
      expect(() => loadApiEnv({ ...deployed, NODE_ENV: "production" })).toThrow(/sample value/);
      expect(() => loadApiEnv({ ...deployed, NODE_ENV: "staging" })).toThrow(/sample value/);
    }

    expect(() =>
      loadWorkerEnv({
        ...validWorkerBase,
        ...providerCredentials,
        NODE_ENV: "production",
        OUTBOX_ENCRYPTION_KEY: "local-dev-outbox-encryption-key-change-me-32",
      }),
    ).toThrow(/sample value/);

    expect(() =>
      loadWorkerEnv({
        ...validWorkerBase,
        ...providerCredentials,
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://aura:aura_local_dev@db:5432/aura_elite",
      }),
    ).toThrow(/sample value/);

    expect(loadApiEnv({ ...validApiBase, ...sampleCust }).NODE_ENV).toBe("development");
  });

  it("rejects reused REVALIDATION_SECRET, identical storefront/admin origins, unsafe secret version, and strips trailing slashes", () => {
    const shared = "r".repeat(32);
    expect(() =>
      loadApiEnv({
        ...validApiBase,
        CUSTOMER_AUTH_SECRET: shared,
        REVALIDATION_SECRET: shared,
      }),
    ).toThrow(/must be different/);

    expect(() =>
      loadApiEnv({
        ...validApiBase,
        STOREFRONT_URL: "https://auraelite.in/",
        ADMIN_URL: "https://auraelite.in",
      }),
    ).toThrow(/different origins/);

    expect(() =>
      loadApiEnv({
        ...validApiBase,
        STAFF_AUTH_SECRET: `999999999999999999999:${"b".repeat(32)}`,
      }),
    ).toThrow(/safe non-negative integer/);

    const env = loadApiEnv({
      ...validApiBase,
      STOREFRONT_URL: "https://shop.auraelite.in/",
      ADMIN_URL: "https://admin.auraelite.in///",
      API_URL: "https://api.auraelite.in/",
    });
    expect(env.STOREFRONT_URL).toBe("https://shop.auraelite.in");
    expect(env.ADMIN_URL).toBe("https://admin.auraelite.in");
    expect(env.API_URL).toBe("https://api.auraelite.in");
  });

  it("validates S3 storage env, allows omitting S3_ENDPOINT for AWS S3, and rejects identical buckets", () => {
    const awsApiEnv = loadApiEnv(validApiBase);
    expect(awsApiEnv.S3_ENDPOINT).toBeUndefined();
    expect(awsApiEnv.S3_BUCKET).toBe("aura-elite-media");
    expect(awsApiEnv.S3_PRIVATE_BUCKET).toBe("aura-elite-private");

    const awsWorkerEnv = loadWorkerEnv({ ...validWorkerBase, S3_ENDPOINT: "" });
    expect(awsWorkerEnv.S3_ENDPOINT).toBeUndefined();

    const minioApiEnv = loadApiEnv({
      ...validApiBase,
      S3_ENDPOINT: "http://localhost:9000/",
      S3_PUBLIC_BASE_URL: "http://localhost:9000/aura-elite-media/",
    });
    expect(minioApiEnv.S3_ENDPOINT).toBe("http://localhost:9000");
    expect(minioApiEnv.S3_PUBLIC_BASE_URL).toBe("http://localhost:9000/aura-elite-media");

    const withoutBucket = { ...validApiBase } as Record<string, string | undefined>;
    delete withoutBucket["S3_BUCKET"];
    expect(() => loadApiEnv(withoutBucket)).toThrow(/S3_BUCKET/);

    const withoutPrivateBucket = { ...validWorkerBase } as Record<string, string | undefined>;
    delete withoutPrivateBucket["S3_PRIVATE_BUCKET"];
    expect(() => loadWorkerEnv(withoutPrivateBucket)).toThrow(/S3_PRIVATE_BUCKET/);

    expect(() =>
      loadApiEnv({ ...validApiBase, S3_PRIVATE_BUCKET: validApiBase.S3_BUCKET }),
    ).toThrow(/different buckets/);

    expect(() =>
      loadWorkerEnv({ ...validWorkerBase, S3_PRIVATE_BUCKET: validWorkerBase.S3_BUCKET }),
    ).toThrow(/different buckets/);
  });

  it("rejects minioadmin S3 credentials in production and staging", () => {
    for (const nodeEnv of ["production", "staging"] as const) {
      expect(() =>
        loadApiEnv({
          ...validApiBase,
          ...providerCredentials,
          NODE_ENV: nodeEnv,
          S3_ACCESS_KEY: "minioadmin",
        }),
      ).toThrow(/sample value/);

      expect(() =>
        loadApiEnv({
          ...validApiBase,
          ...providerCredentials,
          NODE_ENV: nodeEnv,
          S3_SECRET_KEY: "minioadmin",
        }),
      ).toThrow(/sample value/);

      expect(() =>
        loadWorkerEnv({
          ...validWorkerBase,
          ...providerCredentials,
          NODE_ENV: nodeEnv,
          S3_ACCESS_KEY: "minioadmin",
        }),
      ).toThrow(/sample value/);

      expect(() =>
        loadWorkerEnv({
          ...validWorkerBase,
          ...providerCredentials,
          NODE_ENV: nodeEnv,
          S3_SECRET_KEY: "minioadmin",
        }),
      ).toThrow(/sample value/);
    }

    expect(
      loadApiEnv({
        ...validApiBase,
        S3_ACCESS_KEY: "minioadmin",
        S3_SECRET_KEY: "minioadmin",
      }).NODE_ENV,
    ).toBe("development");
  });
});
