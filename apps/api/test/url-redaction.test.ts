import { Writable } from "node:stream";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import { createLogger } from "@aura/logger";
import { createApp } from "../src/app.js";
import { AppError } from "../src/errors/app-error.js";
import { createErrorHandler } from "../src/middleware/error-handler.js";

const testEnv = loadApiEnv({
  NODE_ENV: "test",
  LOG_LEVEL: "info",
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

function captureLogger() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({
    service: "aura-api-test",
    env: "test",
    level: "info",
    destination: stream,
  });
  return { logger, getOutput: () => chunks.join("") };
}

describe("API URL query-string stripping", () => {
  it("strips ?token=SECRET from pinoHttp request logs", async () => {
    const { logger, getOutput } = captureLogger();
    const app = createApp({
      env: testEnv,
      logger,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    await request(app).get("/api/v1/auth/verify-email?token=SECRET_TOKEN_123");

    const output = getOutput();
    expect(output).toContain("/api/v1/auth/verify-email");
    expect(output).not.toContain("SECRET_TOKEN_123");
    expect(output).not.toContain("?token=");
  });

  it("strips ?token=SECRET from error-handler logs for non-operational and unhandled errors", () => {
    const { logger, getOutput } = captureLogger();
    const errorHandler = createErrorHandler(logger);

    const mockReq = {
      originalUrl: "/api/v1/auth/verify-email?token=ERROR_SECRET_456",
    } as Parameters<typeof errorHandler>[1];
    const mockRes = {
      locals: { requestId: "req-1" },
      status() {
        return this;
      },
      json() {
        return this;
      },
    } as unknown as Parameters<typeof errorHandler>[2];

    errorHandler(
      new AppError({
        statusCode: 500,
        code: "INTERNAL_ERROR",
        message: "boom",
        isOperational: false,
      }),
      mockReq,
      mockRes,
      () => {},
    );
    errorHandler(new Error("unexpected"), mockReq, mockRes, () => {});

    const output = getOutput();
    expect(output).toContain("/api/v1/auth/verify-email");
    expect(output).not.toContain("ERROR_SECRET_456");
    expect(output).not.toContain("?token=");
  });
});
