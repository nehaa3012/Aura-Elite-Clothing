import { describe, expect, it } from "vitest";
import { loadApiEnv, loadWorkerEnv } from "./index.js";

const validBase = {
  DATABASE_URL: "postgresql://aura:aura@localhost:5432/aura_elite",
  REDIS_URL: "redis://localhost:6379",
  AUTH_SECRET: "a".repeat(32),
  SESSION_SECRET: "b".repeat(32),
  MFA_ENCRYPTION_KEY: "c".repeat(32),
  REVALIDATION_SECRET: "d".repeat(32),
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
    const env = loadApiEnv({ ...validBase, NODE_ENV: "development", PAYMENT_PROVIDER: "mock" });
    expect(env.PAYMENT_PROVIDER).toBe("mock");
  });

  it("crashes if mock payment or shipping adapters are enabled in production", () => {
    expect(() =>
      loadApiEnv({ ...validBase, NODE_ENV: "production", PAYMENT_PROVIDER: "mock" }),
    ).toThrow(/Mock payment adapter is forbidden/);

    expect(() =>
      loadWorkerEnv({ ...validBase, NODE_ENV: "production", SHIPPING_PROVIDER: "mock" }),
    ).toThrow(/Mock shipping adapter is forbidden/);
  });

  it("allows production config with real provider selections", () => {
    const env = loadApiEnv({
      ...validBase,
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
      expect(() => loadApiEnv({ ...validBase, ...providerCredentials, [key]: "" })).toThrow(
        `${key} is required`,
      );
    }
    expect(() => loadWorkerEnv({ ...validBase, PAYMENT_PROVIDER: "razorpay" })).toThrow(
      "RAZORPAY_KEY_ID is required",
    );
  });

  it("rejects .env.example sample secrets outside local development", () => {
    const sample = { AUTH_SECRET: "local-dev-auth-secret-change-me-32chars-minimum" };
    const deployed = { ...validBase, ...providerCredentials, ...sample };
    expect(() => loadApiEnv({ ...deployed, NODE_ENV: "production" })).toThrow(/sample value/);
    expect(() => loadApiEnv({ ...deployed, NODE_ENV: "staging" })).toThrow(/sample value/);
    expect(() =>
      loadWorkerEnv({
        ...validBase,
        ...providerCredentials,
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://aura:aura_local_dev@db:5432/aura_elite",
      }),
    ).toThrow(/sample value/);
    expect(loadApiEnv({ ...validBase, ...sample }).NODE_ENV).toBe("development");
  });
});
