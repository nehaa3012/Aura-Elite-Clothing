import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import { createLogger } from "@aura/logger";
import { createApp } from "../src/app.js";
import { createStaffAuth } from "../src/modules/auth/staff-auth.js";
import { ADMIN_ORIGIN, OUTBOX_KEY, createActiveAdmin } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const silentLogger = createLogger({ service: "api-staff-mgmt-test", env: "test", level: "silent" });

describe("admin staff management and audit log API", () => {
  let ctx: TestContext;
  let adminDeps: {
    env: ReturnType<typeof loadApiEnv>;
    prisma: TestContext["prisma"];
    redis: TestContext["redis"];
    logger: typeof silentLogger;
    staffAuth: ReturnType<typeof createStaffAuth>;
  };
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
    adminDeps = { env, prisma: ctx.prisma, redis: ctx.redis, logger: silentLogger, staffAuth };
    app = createApp({
      env,
      logger: silentLogger,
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

  it("lists, creates, rejects duplicate/unknown fields, and records audit logs", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "a1@auraelite.local" });

    const createRes = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ email: "a2@auraelite.local", name: "Admin Two" });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.id as string;

    // Duplicate email -> 409
    const dupRes = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ email: "A2@auraelite.local", name: "Dup" });
    expect(dupRes.status).toBe(409);

    // Unknown field -> 400
    const strictRes = await request(app)
      .post("/api/v1/admin/staff")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ email: "a3@auraelite.local", name: "Bad", role: "SUPER_ADMIN" });
    expect(strictRes.status).toBe(400);

    const listRes = await request(app).get("/api/v1/admin/staff").set("Cookie", admin.cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(2);

    const auditRes = await request(app)
      .get("/api/v1/admin/audit-logs?limit=10")
      .set("Cookie", admin.cookie);
    expect(auditRes.status).toBe(200);
    const createdAudit = auditRes.body.items.find(
      (i: { action: string; entityId: string }) =>
        i.action === "staff.created" && i.entityId === createdId,
    );
    expect(createdAudit).toBeTruthy();
    expect(createdAudit.actorStaffId).toBe(admin.id);
    expect(createdAudit.requestId).toBeTruthy();
    const rawAudit = JSON.stringify(auditRes.body.items);
    expect(rawAudit).not.toMatch(/"password"|"secret"|"token"/);
  });

  it("revokes sessions and pending verifications on disable and sends email on reset-mfa", async () => {
    const a1 = await createActiveAdmin(ctx, adminDeps, app, { email: "a1@auraelite.local" });
    const a2 = await createActiveAdmin(ctx, adminDeps, app, { email: "a2@auraelite.local" });

    // Add a pending verification row for a2
    await ctx.prisma.staffVerification.create({
      data: {
        id: "01950f3c-0000-7000-8000-000000000099",
        identifier: "pending-reset",
        value: a2.id,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    const resetMfaRes = await request(app)
      .post(`/api/v1/admin/staff/${a2.id}/reset-mfa`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", a1.cookie);
    expect(resetMfaRes.status).toBe(204);
    expect(await ctx.prisma.staffTwoFactor.count({ where: { userId: a2.id } })).toBe(0);
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { aggregateId: a2.id, eventType: "staff.mfa-reset" },
      }),
    ).toBe(1);

    const disableRes = await request(app)
      .patch(`/api/v1/admin/staff/${a2.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", a1.cookie)
      .send({ status: "DISABLED" });
    expect(disableRes.status).toBe(200);
    expect(await ctx.prisma.staffSession.count({ where: { userId: a2.id } })).toBe(0);
    expect(await ctx.prisma.staffVerification.count({ where: { value: a2.id } })).toBe(0);
  });

  it("refuses disabling the last active admin even under concurrent mutual disable", async () => {
    const a1 = await createActiveAdmin(ctx, adminDeps, app, { email: "a1@auraelite.local" });
    const selfDisable = await request(app)
      .patch(`/api/v1/admin/staff/${a1.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", a1.cookie)
      .send({ status: "DISABLED" });
    expect(selfDisable.status).toBe(409);
    expect(selfDisable.body.error.code).toBe("CONFLICT");

    // Add second admin and try disabling each other concurrently
    const a2 = await createActiveAdmin(ctx, adminDeps, app, { email: "a2@auraelite.local" });
    const [r1, r2] = await Promise.all([
      request(app)
        .patch(`/api/v1/admin/staff/${a2.id}`)
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", a1.cookie)
        .send({ status: "DISABLED" }),
      request(app)
        .patch(`/api/v1/admin/staff/${a1.id}`)
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", a2.cookie)
        .send({ status: "DISABLED" }),
    ]);

    // If the first disable commits and revokes the loser's session before the loser passes
    // requireStaff, the loser receives 401; if both enter the transaction together, 409.
    const sorted = [r1.status, r2.status].sort();
    expect(sorted[0]).toBe(200);
    expect([401, 409]).toContain(sorted[1]);
    expect(await ctx.prisma.staffUser.count({ where: { status: "ACTIVE" } })).toBe(1);
  });

  it("supports cursor pagination over audit logs newest first", async () => {
    const a1 = await createActiveAdmin(ctx, adminDeps, app, { email: "a1@auraelite.local" });
    for (let i = 0; i < 3; i += 1) {
      await request(app)
        .post("/api/v1/admin/staff")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", a1.cookie)
        .send({ email: `p${i}@auraelite.local`, name: `Person ${i}` });
    }

    const page1 = await request(app)
      .get("/api/v1/admin/audit-logs?limit=2")
      .set("Cookie", a1.cookie);
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await request(app)
      .get(`/api/v1/admin/audit-logs?limit=2&cursor=${page1.body.nextCursor}`)
      .set("Cookie", a1.cookie);
    expect(page2.status).toBe(200);
    expect(page2.body.items.length).toBeGreaterThanOrEqual(1);
    const ids1 = new Set(page1.body.items.map((x: { id: string }) => x.id));
    for (const item of page2.body.items as Array<{ id: string }>) {
      expect(ids1.has(item.id)).toBe(false);
    }
  });
});
