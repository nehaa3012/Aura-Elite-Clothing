import net from "node:net";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import { createLogger } from "@aura/logger";
import { createRedisClient } from "@aura/queue";
import { createApp } from "../src/app.js";
import { createCustomerAuth } from "../src/modules/auth/customer-auth.js";
import { createStaffAuth } from "../src/modules/auth/staff-auth.js";
import {
  bootstrapFirstAdmin,
  createStaffMember,
} from "../src/modules/staff/staff-account.service.js";
import { ADMIN_ORIGIN, OUTBOX_KEY, createActiveAdmin } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const STOREFRONT_ORIGIN = "http://localhost:3000";
const silentLogger = createLogger({ service: "api-review-fixes", env: "test", level: "silent" });

function makeEnv(redisUrl = process.env["TEST_REDIS_URL"]) {
  return loadApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: process.env["TEST_DATABASE_URL"],
    REDIS_URL: redisUrl,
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
    STOREFRONT_URL: STOREFRONT_ORIGIN,
    ADMIN_URL: ADMIN_ORIGIN,
    API_URL: "http://localhost:4000",
  });
}

describe("Phase 2 review fixes (TDD)", () => {
  let ctx: TestContext;
  let env: ReturnType<typeof makeEnv>;
  let customerAuth: ReturnType<typeof createCustomerAuth>;
  let staffAuth: ReturnType<typeof createStaffAuth>;
  let adminDeps: {
    env: ReturnType<typeof makeEnv>;
    prisma: TestContext["prisma"];
    redis: TestContext["redis"];
    logger: typeof silentLogger;
    staffAuth: ReturnType<typeof createStaffAuth>;
  };
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    ctx = await createTestContext();
    env = makeEnv();
    customerAuth = createCustomerAuth({
      env,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    staffAuth = createStaffAuth({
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

  it("fails closed quickly (<= 4s) with 503 when Redis accepts TCP but stops responding", async () => {
    const sockets = new Set<net.Socket>();
    const blackhole = net.createServer((socket) => {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => sockets.delete(socket));
    });
    await new Promise<void>((resolve) => blackhole.listen(0, "127.0.0.1", resolve));
    const port = (blackhole.address() as net.AddressInfo).port;
    const stalledRedis = createRedisClient(`redis://127.0.0.1:${port}`);
    stalledRedis.on("error", () => {});

    const stalledCustAuth = createCustomerAuth({
      env,
      prisma: ctx.prisma,
      redis: stalledRedis,
      logger: silentLogger,
    });
    const stalledApp = createApp({
      env,
      logger: silentLogger,
      customerAuth: stalledCustAuth,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    try {
      const start = Date.now();
      const res = await request(stalledApp)
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", STOREFRONT_ORIGIN)
        .timeout(6000)
        .send({ email: "a@example.com", password: "StrongPassword123!" });
      const elapsed = Date.now() - start;

      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("PROVIDER_UNAVAILABLE");
      expect(elapsed).toBeLessThan(5000);
    } finally {
      stalledRedis.disconnect();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => blackhole.close(() => resolve()));
    }
  });

  it("rejects invalid email or blank name in createStaffMember without creating a staff_users row", async () => {
    await expect(
      createStaffMember(adminDeps, {
        email: "not-an-email",
        name: "Bad Admin",
        actorStaffId: null,
      }),
    ).rejects.toThrow();

    await expect(
      createStaffMember(adminDeps, {
        email: "valid@auraelite.local",
        name: "   ",
        actorStaffId: null,
      }),
    ).rejects.toThrow();

    expect(await ctx.prisma.staffUser.count()).toBe(0);
    expect(await ctx.prisma.outboxEvent.count()).toBe(0);
  });

  it("refuses disabling the last working admin when the only other ACTIVE admin has not finished onboarding", async () => {
    const working = await createActiveAdmin(ctx, adminDeps, app, {
      email: "working@auraelite.local",
    });

    // Invite a second admin who has NOT set a password or enrolled MFA
    const inviteRes = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", working.cookie)
      .send({ email: "pending@auraelite.local", name: "Pending Admin" });
    expect(inviteRes.status).toBe(201);

    // Working admin must NOT be allowed to disable themselves while pending admin isn't operational
    const selfDisable = await request(app)
      .patch(`/api/v1/admin/staff/${working.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", working.cookie)
      .send({ status: "DISABLED" });
    expect(selfDisable.status).toBe(409);
    expect(selfDisable.body.error.code).toBe("CONFLICT");

    const stillActive = await ctx.prisma.staffUser.findUniqueOrThrow({ where: { id: working.id } });
    expect(stillActive.status).toBe("ACTIVE");
  });

  it("rejects blank names, overlong names, URLs/scam text in names, and unsafe image URLs on customer sign-up", async () => {
    const blankName = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "   ", email: "blank@example.com", password: "StrongPassword123!" });
    expect(blankName.status).toBe(400);

    const longName = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({
        name: "A".repeat(50_000),
        email: "long@example.com",
        password: "StrongPassword123!",
      });
    expect(longName.status).toBe(400);

    const urlName = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({
        name: "Claim prize at https://phishing.example",
        email: "phish@example.com",
        password: "StrongPassword123!",
      });
    expect(urlName.status).toBe(400);

    const jsImage = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({
        name: "Asha",
        email: "xss@example.com",
        password: "StrongPassword123!",
        image: "javascript:alert(1)",
      });
    expect(jsImage.status).toBe(400);

    expect(await ctx.prisma.user.count()).toBe(0);
    expect(await ctx.prisma.outboxEvent.count()).toBe(0);
  });

  it("rate limits disabled admin logins identically to active/unknown accounts", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "disabled-rl@auraelite.local",
      password: "AdminStrongPassword1!",
    });
    await ctx.prisma.staffUser.update({
      where: { id: admin.id },
      data: { status: "DISABLED" },
    });

    await ctx.redis.flushdb();
    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post("/api/v1/admin/auth/sign-in/email")
        .set("Origin", ADMIN_ORIGIN)
        .send({ email: admin.email, password: "AdminStrongPassword1!" });
      expect(res.status).toBe(401);
    }

    const sixth = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email: admin.email, password: "AdminStrongPassword1!" });
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.code).toBe("RATE_LIMITED");
  });

  it("returns 400 for malformed JSON and 413 for oversized bodies on admin routes (not 500)", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "json-err@auraelite.local",
    });

    const badJson = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("Content-Type", "application/json")
      .send("{invalid-json");
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe("VALIDATION_ERROR");

    const huge = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ email: "big@auraelite.local", name: "X".repeat(120 * 1024) });
    expect(huge.status).toBe(413);
    expect(huge.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("allows recovering from a mistyped bootstrap admin email before any admin completes onboarding", async () => {
    const first = await bootstrapFirstAdmin(adminDeps, {
      email: "adimn-typo@auraelite.local",
      name: "Store Admin",
    });

    // Without replacePending -> refused cleanly
    await expect(
      bootstrapFirstAdmin(adminDeps, {
        email: "admin@auraelite.local",
        name: "Store Admin",
      }),
    ).rejects.toThrow(/replace-pending/i);

    // With replacePending -> disables the mistyped un-onboarded admin, revokes its invite token, creates the new one
    const second = await bootstrapFirstAdmin(adminDeps, {
      email: "admin@auraelite.local",
      name: "Store Admin",
      replacePending: true,
    });
    expect(second.id).not.toBe(first.id);

    const oldRow = await ctx.prisma.staffUser.findUniqueOrThrow({ where: { id: first.id } });
    expect(oldRow.status).toBe("DISABLED");
    expect(await ctx.prisma.staffVerification.count({ where: { value: first.id } })).toBe(0);

    // Once an operational admin exists (password + MFA), even replacePending is refused
    await createActiveAdmin(ctx, adminDeps, app, { email: "real-op@auraelite.local" });
    await expect(
      bootstrapFirstAdmin(adminDeps, {
        email: "blocked@auraelite.local",
        name: "Blocked",
        replacePending: true,
      }),
    ).rejects.toThrow(/operational admin already exists/i);
  });

  it("rejects bare domains and shortlinks in customer sign-up names while allowing initials and titles", async () => {
    for (const scamName of [
      "Claim at evil.example/x",
      "bit.ly/abc",
      "visit free-gifts.com",
      "t.me/scam",
    ]) {
      const res = await request(app)
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", STOREFRONT_ORIGIN)
        .send({ name: scamName, email: "scamcheck@example.com", password: "StrongPassword123!" });
      expect(res.status, scamName).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }

    for (const [idx, validName] of [
      "Dr. Asha Rao",
      "A.K. Sharma",
      "Mary-Jane O'Connor",
    ].entries()) {
      const res = await request(app)
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", STOREFRONT_ORIGIN)
        .send({
          name: validName,
          email: `valid-name-${idx}@example.com`,
          password: "StrongPassword123!",
        });
      expect(res.status, validName).toBe(200);
    }
  });

  it("returns 400 VALIDATION_ERROR (not 500) for null characters in email on admin and customer login", async () => {
    const adminRes = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email: "admin\u0000@auraelite.local", password: "AdminStrongPassword1!" });
    expect(adminRes.status).toBe(400);
    expect(adminRes.body.error.code).toBe("VALIDATION_ERROR");

    const custRes = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "user\u0000@example.com", password: "StrongPassword123!" });
    expect(custRes.status).toBe(400);
    expect(custRes.body.error.code).toBe("VALIDATION_ERROR");
  });
});
