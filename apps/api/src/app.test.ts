import request from "supertest";
import { describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import { createLogger } from "@aura/logger";
import { createApp } from "./app.js";

const testEnv = loadApiEnv({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://aura:aura@localhost:5432/aura_elite",
  REDIS_URL: "redis://localhost:6379",
  CUSTOMER_AUTH_SECRET: "a".repeat(32),
  STAFF_AUTH_SECRET: `1:${"b".repeat(32)}`,
  OUTBOX_ENCRYPTION_KEY: "c".repeat(32),
  REVALIDATION_SECRET: "d".repeat(32),
  S3_REGION: "auto",
  S3_BUCKET: "aura-elite-media",
  S3_PRIVATE_BUCKET: "aura-elite-private",
  S3_ACCESS_KEY: "test-access-key",
  S3_SECRET_KEY: "test-secret-key",
  S3_PUBLIC_BASE_URL: "http://localhost:9000/aura-elite-media",
});

const silentLogger = createLogger({ service: "aura-api-test", env: "test", level: "silent" });

describe("API foundation", () => {
  it("returns 200 on /api/v1/health/live with request ID header", async () => {
    const app = createApp({
      env: testEnv,
      logger: silentLogger,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    const res = await request(app).get("/api/v1/health/live");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("returns 200 when database and redis checks pass", async () => {
    const app = createApp({
      env: testEnv,
      logger: silentLogger,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    const res = await request(app).get("/api/v1/health/ready");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ready");
    expect(res.body.checks.database.status).toBe("ok");
    expect(res.body.checks.redis.status).toBe("ok");
  });

  it("returns 503 when a dependency check fails", async () => {
    const app = createApp({
      env: testEnv,
      logger: silentLogger,
      healthChecks: {
        pingDatabase: async () => {
          throw new Error("connect failed at db.internal:5432");
        },
        pingRedis: async () => {},
      },
    });

    const res = await request(app).get("/api/v1/health/ready");
    expect(res.status).toBe(503);
    expect(res.body.status).toBe("degraded");
    expect(res.body.checks.database.status).toBe("error");
    expect(res.text).not.toContain("db.internal");
    expect(res.body.checks.redis.status).toBe("ok");
  });

  it("returns consistent error envelope for unknown routes", async () => {
    const app = createApp({
      env: testEnv,
      logger: silentLogger,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    const res = await request(app).get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect(res.body.error.requestId).toBeTruthy();
  });
});
