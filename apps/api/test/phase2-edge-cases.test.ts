import { createHmac } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import type { AuthEmailEvent } from "@aura/contracts";
import { createLogger } from "@aura/logger";
import { createRedisClient, openPayload } from "@aura/queue";
import { createApp } from "../src/app.js";
import { createCustomerAuth } from "../src/modules/auth/customer-auth.js";
import { STAFF_SESSION_SECONDS, createStaffAuth } from "../src/modules/auth/staff-auth.js";
import { createStaffMember } from "../src/modules/staff/staff-account.service.js";
import { ADMIN_ORIGIN, OUTBOX_KEY, cookiePair, createActiveAdmin } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const STOREFRONT_ORIGIN = "http://localhost:3000";
const silentLogger = createLogger({ service: "api-edge-test", env: "test", level: "silent" });

function makeEnv(overrides: Partial<Record<string, string>> = {}) {
  return loadApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: process.env["TEST_DATABASE_URL"],
    REDIS_URL: process.env["TEST_REDIS_URL"],
    CUSTOMER_AUTH_SECRET: "a".repeat(32),
    STAFF_AUTH_SECRET: `2:${"n".repeat(32)},1:${"b".repeat(32)}`,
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
    ...overrides,
  });
}

function decodeBase32(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = input.replace(/=+$/, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function computeTotp(totpUri: string, offsetSteps = 0): string {
  const parsed = new URL(totpUri);
  const secret = parsed.searchParams.get("secret");
  if (!secret) throw new Error(`Missing secret in URI: ${totpUri}`);
  const counter = Math.floor(Date.now() / 1000 / 30) + offsetSteps;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", decodeBase32(secret)).update(buf).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const binary =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
    (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
    ((hmac[offset + 3] ?? 0) & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

function extractToken(url: string): string {
  const token = new URL(url).searchParams.get("token");
  if (!token) throw new Error(`Missing token in URL: ${url}`);
  return token;
}

describe("Phase 2 security & edge-case audit (TDD)", () => {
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

  it("isolates CORS strictly between storefront and admin API surfaces", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "cors-a@auraelite.local" });

    // Storefront origin MUST NOT receive ACAO on admin routes or admin auth routes
    const adminMeCross = await request(app)
      .get("/api/v1/admin/me")
      .set("Origin", STOREFRONT_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(adminMeCross.headers["access-control-allow-origin"]).toBeUndefined();

    const adminAuthCross = await request(app)
      .get("/api/v1/admin/auth/get-session")
      .set("Origin", STOREFRONT_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(adminAuthCross.headers["access-control-allow-origin"]).toBeUndefined();

    // Admin origin MUST receive ACAO on admin routes
    const adminMeOk = await request(app)
      .get("/api/v1/admin/me")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(adminMeOk.headers["access-control-allow-origin"]).toBe(ADMIN_ORIGIN);

    // Admin origin MUST NOT receive ACAO on customer routes
    const custMeCross = await request(app).get("/api/v1/me").set("Origin", ADMIN_ORIGIN);
    expect(custMeCross.headers["access-control-allow-origin"]).toBeUndefined();

    const custAuthCross = await request(app)
      .get("/api/v1/auth/get-session")
      .set("Origin", ADMIN_ORIGIN);
    expect(custAuthCross.headers["access-control-allow-origin"]).toBeUndefined();

    // Storefront origin MUST receive ACAO on customer routes
    const custAuthOk = await request(app)
      .get("/api/v1/auth/get-session")
      .set("Origin", STOREFRONT_ORIGIN);
    expect(custAuthOk.headers["access-control-allow-origin"]).toBe(STOREFRONT_ORIGIN);
  });

  it("queues staff password reset with event_type=staff.reset-password and aggregate_type=staff_user", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "reset-type@auraelite.local",
    });

    const res = await request(app)
      .post("/api/v1/admin/auth/request-password-reset")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email: admin.email });
    expect(res.status).toBe(200);

    const row = await ctx.prisma.outboxEvent.findFirst({
      where: { aggregateId: admin.id, eventType: "staff.reset-password" },
    });
    expect(row).not.toBeNull();
    expect(row?.aggregateType).toBe("staff_user");

    const opened = openPayload<AuthEmailEvent>(
      (row!.payloadJson as { sealed: string }).sealed,
      OUTBOX_KEY,
      row!.id,
    );
    expect(opened.type).toBe("staff.reset-password");
    if (opened.type === "staff.reset-password") {
      expect(opened.url.startsWith(`${ADMIN_ORIGIN}/reset-password?token=`)).toBe(true);
    }
  });

  it("handles concurrent duplicate staff invites cleanly with [201, 409] (no 500)", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "race-owner@auraelite.local",
    });

    const [r1, r2] = await Promise.all([
      request(app)
        .post("/api/v1/admin/staff")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie)
        .send({ email: "race@auraelite.local", name: "Race One" }),
      request(app)
        .post("/api/v1/admin/staff")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie)
        .send({ email: "RACE@auraelite.local", name: "Race Two" }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
  });

  it("rate limits MFA verification on the login challenge cookie (even with versioned STAFF_AUTH_SECRET)", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "challenge-rl@auraelite.local",
      password: "AdminStrongPassword1!",
    });

    // Start a fresh login challenge (no session cookie, only signed two_factor cookie)
    await ctx.redis.flushdb();
    const pwStep = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email: admin.email, password: "AdminStrongPassword1!" });
    expect(pwStep.status).toBe(200);
    expect(pwStep.body.twoFactorRedirect).toBe(true);
    const challengeCookie = cookiePair(pwStep.headers["set-cookie"]);

    for (let i = 0; i < 5; i += 1) {
      const r = await request(app)
        .post("/api/v1/admin/auth/two-factor/verify-totp")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", challengeCookie)
        .send({ code: `11111${i}` });
      expect(r.status).toBe(401);
    }

    const sixth = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-totp")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", challengeCookie)
      .send({ code: "111119" });
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.code).toBe("RATE_LIMITED");
  });

  it("rejects raw unhashed DB session tokens and tampered cookies on both customer and staff APIs", async () => {
    // Customer
    await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "Cookie Test", email: "ct@example.com", password: "StrongPassword123!" });
    const vEvent = await ctx.prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: "customer.verify-email" },
    });
    const vPayload = openPayload<AuthEmailEvent>(
      (vEvent.payloadJson as { sealed: string }).sealed,
      OUTBOX_KEY,
      vEvent.id,
    );
    if (vPayload.type !== "customer.verify-email") throw new Error("unexpected");
    await request(app).get(
      `/api/v1/auth/verify-email?token=${encodeURIComponent(extractToken(vPayload.url))}`,
    );
    const custLogin = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "ct@example.com", password: "StrongPassword123!" });
    const custSetCookie = (custLogin.headers["set-cookie"] as unknown as string[]).find((c) =>
      c.startsWith("aec_cust"),
    )!;
    const custCookieName = custSetCookie.split("=")[0]!;
    const custDbSession = await ctx.prisma.session.findFirstOrThrow();

    // Raw unhashed DB token without HMAC signature -> 401
    const rawCustRes = await request(app)
      .get("/api/v1/me")
      .set("Cookie", `${custCookieName}=${custDbSession.token}`);
    expect(rawCustRes.status).toBe(401);

    // Tampered signature -> 401
    const tamperedCust = custSetCookie.split(";")[0]!.slice(0, -2) + "xx";
    const tamperedCustRes = await request(app).get("/api/v1/me").set("Cookie", tamperedCust);
    expect(tamperedCustRes.status).toBe(401);

    // Staff
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "ct-admin@auraelite.local",
    });
    const adminCookieName = admin.cookie.split("=")[0]!;
    const staffDbSession = await ctx.prisma.staffSession.findFirstOrThrow({
      where: { userId: admin.id },
    });

    const rawStaffRes = await request(app)
      .get("/api/v1/admin/me")
      .set("Cookie", `${adminCookieName}=${staffDbSession.token}`);
    expect(rawStaffRes.status).toBe(401);

    const tamperedStaff = admin.cookie.slice(0, -2) + "xx";
    const tamperedStaffRes = await request(app)
      .get("/api/v1/admin/me")
      .set("Cookie", tamperedStaff);
    expect(tamperedStaffRes.status).toBe(401);
  });

  it("returns 413 cleanly when auth payload exceeds 100KB", async () => {
    const huge = "x".repeat(120 * 1024);
    const res = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "a@example.com", password: huge });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("fails closed with 503 PROVIDER_UNAVAILABLE when Redis is down for customer, staff, and admin routes", async () => {
    const brokenRedis = createRedisClient("redis://127.0.0.1:1");
    brokenRedis.on("error", () => {});

    const brokenCustAuth = createCustomerAuth({
      env,
      prisma: ctx.prisma,
      redis: brokenRedis,
      logger: silentLogger,
    });
    const brokenStaffAuth = createStaffAuth({
      env,
      prisma: ctx.prisma,
      redis: brokenRedis,
      logger: silentLogger,
    });
    const brokenApp = createApp({
      env,
      logger: silentLogger,
      customerAuth: brokenCustAuth,
      staffAuth: brokenStaffAuth,
      adminDeps: {
        env,
        prisma: ctx.prisma,
        redis: brokenRedis,
        logger: silentLogger,
        staffAuth: brokenStaffAuth,
      },
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    const custRes = await request(brokenApp)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "a@example.com", password: "StrongPassword123!" });
    expect(custRes.status).toBe(503);
    expect(custRes.body.error.code).toBe("PROVIDER_UNAVAILABLE");

    const staffRes = await request(brokenApp)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email: "a@auraelite.local", password: "AdminStrongPassword1!" });
    expect(staffRes.status).toBe(503);
    expect(staffRes.body.error.code).toBe("PROVIDER_UNAVAILABLE");

    // Admin route with valid session cookie must also fail closed 503 when Redis is down
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "redis-down@auraelite.local",
    });
    const adminRouteRes = await request(brokenApp)
      .get("/api/v1/admin/me")
      .set("Cookie", admin.cookie);
    expect(adminRouteRes.status).toBe(503);
    expect(adminRouteRes.body.error.code).toBe("PROVIDER_UNAVAILABLE");

    brokenRedis.disconnect();
  });

  it("enforces staff session fixed 12h expiry (step-up MFA does NOT extend expiresAt)", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "fixed-ttl@auraelite.local",
    });
    const before = await ctx.prisma.staffSession.findFirstOrThrow({
      where: { userId: admin.id },
    });
    const backdatedExpiry = new Date(Date.now() + 2 * 60 * 60_000);
    await ctx.prisma.staffSession.update({
      where: { id: before.id },
      data: {
        expiresAt: backdatedExpiry,
        mfaVerifiedAt: new Date(Date.now() - 20 * 60_000),
      },
    });

    await ctx.redis.flushdb();
    const stepUpRes = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-totp")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ code: computeTotp(admin.totpURI!, 1) });
    expect(stepUpRes.status).toBe(200);

    const after = await ctx.prisma.staffSession.findUniqueOrThrow({ where: { id: before.id } });
    expect(after.expiresAt.getTime()).toBe(backdatedExpiry.getTime());
    expect(Date.now() - after.mfaVerifiedAt!.getTime()).toBeLessThan(10_000);
    const createdTtl = (before.expiresAt.getTime() - before.createdAt.getTime()) / 1000;
    expect(Math.abs(createdTtl - STAFF_SESSION_SECONDS)).toBeLessThan(5);
  });

  it("locks staff MFA after 10 consecutive failed login-challenge attempts", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "lockout@auraelite.local",
      password: "AdminStrongPassword1!",
    });

    // Better Auth's persistent accountLockout runs on the login challenge (`isSignIn`),
    // with 5 attempts per challenge cookie -> 2 challenges x 5 failures = 10 -> lockedUntil set.
    for (let challenge = 0; challenge < 2; challenge += 1) {
      await ctx.redis.flushdb();
      const pwStep = await request(app)
        .post("/api/v1/admin/auth/sign-in/email")
        .set("Origin", ADMIN_ORIGIN)
        .send({ email: admin.email, password: "AdminStrongPassword1!" });
      expect(pwStep.status).toBe(200);
      const challengeCookie = cookiePair(pwStep.headers["set-cookie"]);

      for (let i = 0; i < 5; i += 1) {
        const r = await request(app)
          .post("/api/v1/admin/auth/two-factor/verify-totp")
          .set("Origin", ADMIN_ORIGIN)
          .set("Cookie", challengeCookie)
          .send({ code: String(200000 + challenge * 10 + i) });
        expect(r.status).toBe(401);
      }
    }

    const factor = await ctx.prisma.staffTwoFactor.findUniqueOrThrow({
      where: { userId: admin.id },
    });
    expect(factor.failedVerificationCount).toBe(10);
    expect(factor.lockedUntil).not.toBeNull();

    // Next login challenge must immediately be rejected with 429
    await ctx.redis.flushdb();
    const lockedPwStep = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email: admin.email, password: "AdminStrongPassword1!" });
    const lockedChallenge = cookiePair(lockedPwStep.headers["set-cookie"]);
    const blocked = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-totp")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", lockedChallenge)
      .send({ code: computeTotp(admin.totpURI!, 1) });
    expect(blocked.status).toBe(429);
  });

  it("sets Secure cookie flag in production and never sets a wildcard Domain attribute", async () => {
    const prodEnv = makeEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://aura_prod:strong-pw@db.internal:5432/aura_elite",
      STOREFRONT_URL: "https://shop.auraelite.in",
      ADMIN_URL: "https://admin.auraelite.in",
      API_URL: "https://api.auraelite.in",
      PAYMENT_PROVIDER: "razorpay",
      RAZORPAY_KEY_ID: "rzp_live_test",
      RAZORPAY_KEY_SECRET: "rzp_secret_test",
      RAZORPAY_WEBHOOK_SECRET: "rzp_wh_test",
      SHIPPING_PROVIDER: "manual",
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_test_key",
    });
    const prodStaffAuth = createStaffAuth({
      env: prodEnv,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    const prodApp = createApp({
      env: prodEnv,
      logger: silentLogger,
      staffAuth: prodStaffAuth,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    const { id } = await createStaffMember(
      {
        env: prodEnv,
        prisma: ctx.prisma,
        redis: ctx.redis,
        logger: silentLogger,
        staffAuth: prodStaffAuth,
      },
      { email: "prod@auraelite.in", name: "Prod Admin", actorStaffId: null },
    );
    const inviteRow = await ctx.prisma.outboxEvent.findFirstOrThrow({
      where: { aggregateId: id, eventType: "staff.set-password" },
    });
    const invite = openPayload<AuthEmailEvent>(
      (inviteRow.payloadJson as { sealed: string }).sealed,
      OUTBOX_KEY,
      inviteRow.id,
    );
    if (invite.type !== "staff.set-password") throw new Error("unexpected");
    await request(prodApp)
      .post("/api/v1/admin/auth/reset-password")
      .set("Origin", "https://admin.auraelite.in")
      .send({ newPassword: "ProdStrongPassword1!", token: extractToken(invite.url) });

    const loginRes = await request(prodApp)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", "https://admin.auraelite.in")
      .send({ email: "prod@auraelite.in", password: "ProdStrongPassword1!" });
    expect(loginRes.status).toBe(200);
    const setCookies = (loginRes.headers["set-cookie"] as unknown as string[]) ?? [];
    const sessionCookie = setCookies.find((c) => c.includes("aec_admin"))!;
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/Secure/i);
    expect(sessionCookie).toMatch(/SameSite=Strict/i);
    expect(sessionCookie).not.toMatch(/Domain=/i);
  });

  it("enforces password length boundaries (9 rejected, 10 accepted, 128 accepted, 129 rejected)", async () => {
    const tooShort = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "Short", email: "s9@example.com", password: "a".repeat(9) });
    expect(tooShort.status).toBe(400);

    const minOk = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "MinOk", email: "s10@example.com", password: "a".repeat(10) });
    expect(minOk.status).toBe(200);

    const maxOk = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "MaxOk", email: "s128@example.com", password: "a".repeat(128) });
    expect(maxOk.status).toBe(200);

    const tooLong = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "Long", email: "s129@example.com", password: "a".repeat(129) });
    expect(tooLong.status).toBe(400);
  });

  it("validates staff PATCH/audit-log edge cases (empty body, bad UUID, unknown ID, bad cursor)", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "val@auraelite.local" });

    const emptyPatch = await request(app)
      .patch(`/api/v1/admin/staff/${admin.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({});
    expect(emptyPatch.status).toBe(400);

    const badUuid = await request(app)
      .patch("/api/v1/admin/staff/not-a-uuid")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ name: "Nope" });
    expect(badUuid.status).toBe(400);

    const missingId = await request(app)
      .patch("/api/v1/admin/staff/01950f3c-0000-7000-8000-0000000000ff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ name: "Ghost" });
    expect(missingId.status).toBe(404);

    const badCursor = await request(app)
      .get("/api/v1/admin/audit-logs?cursor=not-a-uuid")
      .set("Cookie", admin.cookie);
    expect(badCursor.status).toBe(400);

    const badLimit = await request(app)
      .get("/api/v1/admin/audit-logs?limit=500")
      .set("Cookie", admin.cookie);
    expect(badLimit.status).toBe(400);
  });
});
