import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import { createLogger } from "@aura/logger";
import { createApp } from "../src/app.js";
import { createCustomerAuth } from "../src/modules/auth/customer-auth.js";
import { createStaffAuth } from "../src/modules/auth/staff-auth.js";
import { createActiveAdmin, ADMIN_ORIGIN, OUTBOX_KEY, cookiePair } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const silentLogger = createLogger({
  service: "api-admin-access-test",
  env: "test",
  level: "silent",
});

describe("admin route protection", () => {
  let ctx: TestContext;
  let adminDeps: {
    env: ReturnType<typeof loadApiEnv>;
    prisma: TestContext["prisma"];
    redis: TestContext["redis"];
    logger: typeof silentLogger;
    staffAuth: ReturnType<typeof createStaffAuth>;
  };
  let customerAuth: ReturnType<typeof createCustomerAuth>;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    ctx = await createTestContext();
    const env = loadApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL: process.env["TEST_DATABASE_URL"],
      REDIS_URL: process.env["TEST_REDIS_URL"],
      CUSTOMER_AUTH_SECRET: "a".repeat(32),
      STAFF_AUTH_SECRET: `1:${"b".repeat(32)}`,
      OUTBOX_ENCRYPTION_KEY: OUTBOX_KEY,
      REVALIDATION_SECRET: "d".repeat(32),
      S3_REGION: "auto",
      S3_BUCKET: "aura-elite-media",
      S3_PRIVATE_BUCKET: "aura-elite-private",
      S3_ACCESS_KEY: "test-access-key",
      S3_SECRET_KEY: "test-secret-key",
      S3_PUBLIC_BASE_URL: "http://localhost:9000/aura-elite-media",
      STOREFRONT_URL: "http://localhost:3000",
      ADMIN_URL: ADMIN_ORIGIN,
      API_URL: "http://localhost:4000",
    });
    const staffAuth = createStaffAuth({
      env,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    customerAuth = createCustomerAuth({
      env,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    adminDeps = { env, prisma: ctx.prisma, redis: ctx.redis, logger: silentLogger, staffAuth };
    app = createApp({
      env,
      logger: silentLogger,
      customerAuth,
      staffAuth,
      adminDeps,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("returns 401 without a session, including for unknown /admin/x routes", async () => {
    const me = await request(app).get("/api/v1/admin/me");
    expect(me.status).toBe(401);
    expect(me.headers["cache-control"]).toBe("no-store");

    const unknown = await request(app).get("/api/v1/admin/x");
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("blocks staff without MFA with 403 MFA_ENROLMENT_REQUIRED", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "nomfa@auraelite.local",
      enrolMfa: false,
    });
    const res = await request(app).get("/api/v1/admin/me").set("Cookie", admin.cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("MFA_ENROLMENT_REQUIRED");
  });

  it("returns 401 for a customer session hitting admin routes", async () => {
    const cust = await customerAuth.api.signUpEmail({
      asResponse: true,
      body: { name: "Cust", email: "c@example.com", password: "StrongPassword123!" },
    });
    const custCookie = cookiePair(cust.headers.getSetCookie());
    const checks = [
      request(app).get("/api/v1/admin/me").set("Cookie", custCookie),
      request(app).get("/api/v1/admin/products").set("Cookie", custCookie),
      request(app)
        .post("/api/v1/admin/media/presign")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", custCookie)
        .send({}),
      request(app)
        .post("/api/v1/admin/inventory/adjustments")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", custCookie)
        .send({}),
      request(app)
        .post("/api/v1/admin/products/import-csv/presign")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", custCookie)
        .send({}),
      request(app)
        .post("/api/v1/admin/products/import-csv")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", custCookie)
        .send({}),
    ];
    const results = await Promise.all(checks);
    for (const res of results) {
      expect(res.status).toBe(401);
    }
  });

  it("allows active MFA-verified admin, blocks immediately on disable, and enforces origin on POST", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "ok@auraelite.local",
      name: "Alice Admin",
    });

    const ok = await request(app).get("/api/v1/admin/me").set("Cookie", admin.cookie);
    expect(ok.status).toBe(200);
    expect(ok.headers["cache-control"]).toBe("no-store");
    expect(ok.body).toEqual({ id: admin.id, name: "Alice Admin", email: "ok@auraelite.local" });

    // Missing or wrong origin on write -> 403
    const noOrigin = await request(app)
      .post("/api/v1/admin/staff")
      .set("Cookie", admin.cookie)
      .send({ email: "x@auraelite.local", name: "X" });
    expect(noOrigin.status).toBe(403);
    expect(noOrigin.body.error.code).toBe("CSRF_INVALID");

    const evilOrigin = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", "https://evil.example")
      .set("Cookie", admin.cookie)
      .send({ email: "x@auraelite.local", name: "X" });
    expect(evilOrigin.status).toBe(403);
    expect(evilOrigin.body.error.code).toBe("CSRF_INVALID");

    // Disabling blocks the very next request
    await ctx.prisma.staffUser.update({ where: { id: admin.id }, data: { status: "DISABLED" } });
    const afterDisable = await request(app).get("/api/v1/admin/me").set("Cookie", admin.cookie);
    expect(afterDisable.status).toBe(401);
  });

  it("enforces step-up MFA at 14m59s (pass) vs 15m01s (401)", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "stepup@auraelite.local",
    });

    // 14m 59s ago -> allowed
    await ctx.prisma.staffSession.updateMany({
      where: { userId: admin.id },
      data: { mfaVerifiedAt: new Date(Date.now() - (14 * 60 + 59) * 1000) },
    });
    const ok = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ email: "second@auraelite.local", name: "Second" });
    expect(ok.status).toBe(201);

    // 15m 01s ago -> rejected
    await ctx.prisma.staffSession.updateMany({
      where: { userId: admin.id },
      data: { mfaVerifiedAt: new Date(Date.now() - (15 * 60 + 1) * 1000) },
    });
    const expired = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ email: "third@auraelite.local", name: "Third" });
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe("MFA_STEP_UP_REQUIRED");
  });
});
