import { createHmac } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import type { AuthEmailEvent } from "@aura/contracts";
import { createLogger } from "@aura/logger";
import { openPayload } from "@aura/queue";
import { generateUuidV7 } from "@aura/utils";
import { createApp } from "../src/app.js";
import { recordAudit } from "../src/modules/audit/audit.service.js";
import { createCustomerAuth } from "../src/modules/auth/customer-auth.js";
import { STAFF_SESSION_SECONDS, createStaffAuth } from "../src/modules/auth/staff-auth.js";
import { createStaffMember, resetStaffMfa } from "../src/modules/staff/staff-account.service.js";
import { createTestContext, type TestContext } from "./harness.js";

const ADMIN_ORIGIN = "http://localhost:3001";
const STOREFRONT_ORIGIN = "http://localhost:3000";
const OUTBOX_KEY = "c".repeat(32);
const OLD_STAFF_SECRET = "b".repeat(32);
const NEW_STAFF_SECRET = "n".repeat(32);
const silentLogger = createLogger({ service: "api-staff-test", env: "test", level: "silent" });

function makeEnv(staffSecret = `1:${OLD_STAFF_SECRET}`, redisUrl = process.env["TEST_REDIS_URL"]) {
  return loadApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: process.env["TEST_DATABASE_URL"],
    REDIS_URL: redisUrl,
    CUSTOMER_AUTH_SECRET: "a".repeat(32),
    STAFF_AUTH_SECRET: staffSecret,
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

function cookiePair(setCookies: unknown): string {
  const list = Array.isArray(setCookies) ? (setCookies as string[]) : [];
  return list.map((c) => c.split(";")[0]).join("; ");
}

async function latestOutbox(ctx: TestContext, eventType: AuthEmailEvent["type"]) {
  const row = await ctx.prisma.outboxEvent.findFirstOrThrow({
    where: { eventType },
    orderBy: { createdAt: "desc" },
  });
  return openPayload<AuthEmailEvent>(
    (row.payloadJson as { sealed: string }).sealed,
    OUTBOX_KEY,
    row.id,
  );
}

describe("admin authentication and mandatory MFA", () => {
  let ctx: TestContext;
  let env: ReturnType<typeof makeEnv>;
  let staffAuth: ReturnType<typeof createStaffAuth>;
  let customerAuth: ReturnType<typeof createCustomerAuth>;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    ctx = await createTestContext();
    env = makeEnv();
    staffAuth = createStaffAuth({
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
    app = createApp({
      env,
      logger: silentLogger,
      customerAuth,
      staffAuth,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function createAndSetPassword(
    email = "admin@auraelite.local",
    password = "AdminStrongPassword1!",
  ) {
    const { id } = await createStaffMember(
      { env, prisma: ctx.prisma, redis: ctx.redis, logger: silentLogger, staffAuth },
      { email, name: "Store Admin", actorStaffId: null },
    );
    expect(await ctx.prisma.staffAccount.count({ where: { userId: id } })).toBe(0);

    const invite = await latestOutbox(ctx, "staff.set-password");
    if (invite.type !== "staff.set-password") throw new Error("unexpected");
    expect(invite.url.startsWith(`${ADMIN_ORIGIN}/reset-password?token=`)).toBe(true);
    const token = extractToken(invite.url);

    const resetRes = await request(app)
      .post("/api/v1/admin/auth/reset-password")
      .set("Origin", ADMIN_ORIGIN)
      .send({ newPassword: password, token });
    expect(resetRes.status).toBe(200);
    expect(await ctx.prisma.staffAccount.count({ where: { userId: id } })).toBe(1);
    return { id, email, password, token };
  }

  async function enrolMfa(cookie: string, password: string) {
    const enableRes = await request(app)
      .post("/api/v1/admin/auth/two-factor/enable")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookie)
      .send({ password });
    expect(enableRes.status).toBe(200);
    const totpURI = enableRes.body.totpURI as string;
    const backupCodes = enableRes.body.backupCodes as string[];
    const enrolmentCode = computeTotp(totpURI, 0);

    const verifyRes = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-totp")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookie)
      .send({ code: enrolmentCode });
    expect(verifyRes.status).toBe(200);
    const nextCookie = cookiePair(verifyRes.headers["set-cookie"]) || cookie;

    return { totpURI, backupCodes, enrolmentCode, cookie: nextCookie };
  }

  it("returns 404 for every disallowed staff Better Auth route", async () => {
    const blocked = [
      "/sign-up/email",
      "/two-factor/disable",
      "/two-factor/get-totp-uri",
      "/two-factor/send-otp",
      "/two-factor/verify-otp",
      "/change-password",
      "/update-user",
      "/change-email",
      "/delete-user",
    ];
    for (const path of blocked) {
      const res = await request(app)
        .post(`/api/v1/admin/auth${path}`)
        .set("Origin", ADMIN_ORIGIN)
        .send({});
      expect(res.status, path).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }
  });

  it("enforces full MFA login flow, blocks enrolment replay, prevents re-enrol, and disables trustDevice", async () => {
    const { id, email, password } = await createAndSetPassword();

    const firstLogin = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    expect(firstLogin.status).toBe(200);
    const setupCookie = cookiePair(firstLogin.headers["set-cookie"]);
    expect(setupCookie).toContain("aec_admin");

    const {
      totpURI,
      backupCodes,
      enrolmentCode,
      cookie: mfaCookie,
    } = await enrolMfa(setupCookie, password);

    // Block re-enrolling when MFA is already on
    const reEnrol = await request(app)
      .post("/api/v1/admin/auth/two-factor/enable")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", mfaCookie)
      .send({ password });
    expect(reEnrol.status).toBe(409);

    // Step-up required if mfaVerifiedAt is stale (>15m)
    await ctx.prisma.staffSession.updateMany({
      where: { userId: id },
      data: { mfaVerifiedAt: new Date(Date.now() - 16 * 60_000) },
    });
    const staleBackup = await request(app)
      .post("/api/v1/admin/auth/two-factor/generate-backup-codes")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", mfaCookie)
      .send({ password });
    expect(staleBackup.status).toBe(401);
    expect(staleBackup.body.error.code).toBe("MFA_STEP_UP_REQUIRED");

    // Log out, then log back in -> no session cookie until MFA code accepted
    await request(app)
      .post("/api/v1/admin/auth/sign-out")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", mfaCookie);

    const pwStep = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    expect(pwStep.status).toBe(200);
    expect(pwStep.body.twoFactorRedirect).toBe(true);
    const pwCookies = (pwStep.headers["set-cookie"] as unknown as string[]) ?? [];
    expect(pwCookies.some((c) => /session_token=[^;]+/.test(c))).toBe(false);
    const challengeCookie = cookiePair(pwCookies);

    // Reusing the enrolment code immediately must fail with MFA_CODE_REUSED
    const replay = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-totp")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", challengeCookie)
      .send({ code: enrolmentCode, trustDevice: true });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe("MFA_CODE_REUSED");

    // Fresh code (offset +1 step is valid within Better Auth's +/-1 window or wait — test concurrent race!)
    const freshCode = computeTotp(totpURI, 1);
    const [r1, r2] = await Promise.all([
      request(app)
        .post("/api/v1/admin/auth/two-factor/verify-totp")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", challengeCookie)
        .send({ code: freshCode, trustDevice: true }),
      request(app)
        .post("/api/v1/admin/auth/two-factor/verify-totp")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", challengeCookie)
        .send({ code: freshCode, trustDevice: true }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 401]);
    const winner = r1.status === 200 ? r1 : r2;
    const winnerCookies = (winner.headers["set-cookie"] as unknown as string[]) ?? [];
    expect(winnerCookies.some((c) => c.includes("trust_device"))).toBe(false);

    const dbSession = await ctx.prisma.staffSession.findFirstOrThrow({ where: { userId: id } });
    expect(dbSession.mfaVerifiedAt).not.toBeNull();
    const ttlSec = (dbSession.expiresAt.getTime() - dbSession.createdAt.getTime()) / 1000;
    expect(Math.abs(ttlSec - STAFF_SESSION_SECONDS)).toBeLessThan(5);

    // Backup code works once
    await ctx.redis.flushdb();
    const pwStep2 = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    const challenge2 = cookiePair(pwStep2.headers["set-cookie"]);
    const backupRes = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-backup-code")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", challenge2)
      .send({ code: backupCodes[0] });
    expect(backupRes.status).toBe(200);

    await ctx.redis.flushdb();
    const pwStep3 = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    const challenge3 = cookiePair(pwStep3.headers["set-cookie"]);
    const backupReuse = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-backup-code")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", challenge3)
      .send({ code: backupCodes[0] });
    expect(backupReuse.status).toBe(401);
  });

  it("hides DISABLED status on password step and blocks staff disabled mid-MFA challenge", async () => {
    const { id, email, password } = await createAndSetPassword("disabled@auraelite.local");
    const login = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    const { totpURI } = await enrolMfa(cookiePair(login.headers["set-cookie"]), password);

    // Challenge starts while ACTIVE
    const challengeRes = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    const challengeCookie = cookiePair(challengeRes.headers["set-cookie"]);

    // Disable staff between password and code (no new session must be created)
    const sessionsBefore = await ctx.prisma.staffSession.count({ where: { userId: id } });
    await ctx.prisma.staffUser.update({ where: { id }, data: { status: "DISABLED" } });

    const mfaRes = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-totp")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", challengeCookie)
      .send({ code: computeTotp(totpURI, 1) });
    expect(mfaRes.status).toBe(401);
    expect(await ctx.prisma.staffSession.count({ where: { userId: id } })).toBe(sessionsBefore);

    // Password step matches unknown email exactly
    const disabledLogin = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    const unknownLogin = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email: "unknown@auraelite.local", password });
    expect(disabledLogin.status).toBe(401);
    expect({ ...disabledLogin.body.error, requestId: "x" }).toEqual({
      ...unknownLogin.body.error,
      requestId: "x",
    });
  });

  it("rate limits 6 wrong MFA codes in a minute on an active session", async () => {
    const { email, password } = await createAndSetPassword("ratemfa@auraelite.local");
    const login = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    const cookie = cookiePair(login.headers["set-cookie"]);
    const { cookie: mfaCookie } = await enrolMfa(cookie, password);

    // Already used 1 attempt in enrolMfa -> reset bucket, then test 5 allowed + 6th 429
    await ctx.redis.flushdb();
    for (let i = 0; i < 5; i += 1) {
      const r = await request(app)
        .post("/api/v1/admin/auth/two-factor/verify-totp")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", mfaCookie)
        .send({ code: `00000${i}` });
      expect(r.status).toBe(401);
    }
    const sixth = await request(app)
      .post("/api/v1/admin/auth/two-factor/verify-totp")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", mfaCookie)
      .send({ code: "000009" });
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.code).toBe("RATE_LIMITED");
  });

  it("keeps MFA working while invalidating old cookies after STAFF_AUTH_SECRET rotation", async () => {
    const { email, password } = await createAndSetPassword("rotate@auraelite.local");
    const login = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    const oldCookie = cookiePair(login.headers["set-cookie"]);
    const { totpURI, cookie: oldMfaCookie } = await enrolMfa(oldCookie, password);

    const rotatedEnv = makeEnv(`2:${NEW_STAFF_SECRET},1:${OLD_STAFF_SECRET}`);
    const rotatedAuth = createStaffAuth({
      env: rotatedEnv,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    const rotatedApp = createApp({
      env: rotatedEnv,
      logger: silentLogger,
      staffAuth: rotatedAuth,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    // Old cookie is rejected
    const oldSessionRes = await request(rotatedApp)
      .get("/api/v1/admin/auth/get-session")
      .set("Cookie", oldMfaCookie);
    expect(oldSessionRes.body).toBeNull();

    // New login with same authenticator still decrypts MFA secret and succeeds
    await ctx.redis.flushdb();
    const pwRes = await request(rotatedApp)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    expect(pwRes.body.twoFactorRedirect).toBe(true);
    const verifyRes = await request(rotatedApp)
      .post("/api/v1/admin/auth/two-factor/verify-totp")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookiePair(pwRes.headers["set-cookie"]))
      .send({ code: computeTotp(totpURI, 1) });
    expect(verifyRes.status).toBe(200);
  });

  it("accepts invite link at 23 hours and rejects it at 25 hours", async () => {
    const { id } = await createStaffMember(
      { env, prisma: ctx.prisma, redis: ctx.redis, logger: silentLogger, staffAuth },
      { email: "invite@auraelite.local", name: "Invite", actorStaffId: null },
    );
    const invite = await latestOutbox(ctx, "staff.set-password");
    if (invite.type !== "staff.set-password") throw new Error("unexpected");
    const token = extractToken(invite.url);

    // 23 hours elapsed -> 1 hour remaining
    await ctx.prisma.staffVerification.updateMany({
      where: { value: id },
      data: { expiresAt: new Date(Date.now() + 60 * 60_000) },
    });
    const okRes = await request(app)
      .post("/api/v1/admin/auth/reset-password")
      .set("Origin", ADMIN_ORIGIN)
      .send({ newPassword: "ValidInvitePassword1!", token });
    expect(okRes.status).toBe(200);

    // Expired invite (25 hours elapsed)
    const { id: id2 } = await createStaffMember(
      { env, prisma: ctx.prisma, redis: ctx.redis, logger: silentLogger, staffAuth },
      { email: "invite2@auraelite.local", name: "Invite 2", actorStaffId: null },
    );
    const invite2 = await latestOutbox(ctx, "staff.set-password");
    if (invite2.type !== "staff.set-password") throw new Error("unexpected");
    const token2 = extractToken(invite2.url);
    await ctx.prisma.staffVerification.updateMany({
      where: { value: id2 },
      data: { expiresAt: new Date(Date.now() - 60 * 60_000) },
    });
    const expiredRes = await request(app)
      .post("/api/v1/admin/auth/reset-password")
      .set("Origin", ADMIN_ORIGIN)
      .send({ newPassword: "ValidInvitePassword1!", token: token2 });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.error.code).toBe("INVALID_TOKEN");
  });

  it("rejects customer cookie on staff routes and staff cookie on customer routes", async () => {
    const { email, password } = await createAndSetPassword("iso@auraelite.local");
    const staffLogin = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    const staffCookie = cookiePair(staffLogin.headers["set-cookie"]);

    const custMeWithStaff = await request(app).get("/api/v1/me").set("Cookie", staffCookie);
    expect(custMeWithStaff.status).toBe(401);

    // Create a customer session directly
    const cust = await customerAuth.api.signUpEmail({
      asResponse: true,
      body: { name: "Cust", email: "cust@example.com", password: "StrongPassword123!" },
    });
    expect(cust.status).toBe(200);
    const custCookie = cookiePair(cust.headers.getSetCookie());

    const staffSessionWithCust = await request(app)
      .get("/api/v1/admin/auth/get-session")
      .set("Cookie", custCookie);
    expect(staffSessionWithCust.body).toBeNull();
  });

  it("strips password, secret, token and code keys in recordAudit", async () => {
    await ctx.prisma.$transaction(async (tx) => {
      await recordAudit(tx, {
        actorStaffId: null,
        action: "test.redaction",
        entityType: "staff_user",
        entityId: generateUuidV7(),
        before: { name: "A", password: "p", mfaSecret: "s", resetToken: "t", backupCode: "c" },
        after: { name: "B", nested: { passwordHash: "h", secret: "x" } },
      });
    });

    const row = await ctx.prisma.auditLog.findFirstOrThrow();
    expect(row.beforeJson).toEqual({ name: "A" });
    expect(row.afterJson).toEqual({ name: "B", nested: {} });
  });

  it("clears MFA factor and sessions and queues email on resetStaffMfa", async () => {
    const { id, email, password } = await createAndSetPassword("resetmfa@auraelite.local");
    const login = await request(app)
      .post("/api/v1/admin/auth/sign-in/email")
      .set("Origin", ADMIN_ORIGIN)
      .send({ email, password });
    await enrolMfa(cookiePair(login.headers["set-cookie"]), password);

    await resetStaffMfa(
      { env, prisma: ctx.prisma, redis: ctx.redis, logger: silentLogger },
      { staffId: id, actorStaffId: null },
    );

    expect(await ctx.prisma.staffTwoFactor.count({ where: { userId: id } })).toBe(0);
    expect(await ctx.prisma.staffSession.count({ where: { userId: id } })).toBe(0);
    const notice = await latestOutbox(ctx, "staff.mfa-reset");
    expect(notice.to).toBe(email);
  });
});
