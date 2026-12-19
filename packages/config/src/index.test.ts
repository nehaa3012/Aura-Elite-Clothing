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
      PAYMENT_PROVIDER: "razorpay",
      SHIPPING_PROVIDER: "shiprocket",
    });
    expect(env.PAYMENT_PROVIDER).toBe("razorpay");
  });
});
