import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import type { AuthEmailEvent } from "@aura/contracts";
import { createLogger } from "@aura/logger";
import { openPayload } from "@aura/queue";
import { createApp } from "../src/app.js";
import { createCustomerAuth } from "../src/modules/auth/customer-auth.js";
import { createTestContext, type TestContext } from "./harness.js";

const STOREFRONT_ORIGIN = "http://localhost:3000";
const OUTBOX_KEY = "c".repeat(32);
const silentLogger = createLogger({ service: "api-cust-test", env: "test", level: "silent" });

function makeEnv(trustProxyHops = 0) {
  return loadApiEnv({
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
    STOREFRONT_URL: STOREFRONT_ORIGIN,
    ADMIN_URL: "http://localhost:3001",
    API_URL: "http://localhost:4000",
    TRUST_PROXY_HOPS: String(trustProxyHops),
  });
}

async function waitForOutboxEvent(
  ctx: TestContext,
  eventType: AuthEmailEvent["type"],
  minCount = 1,
) {
  const start = Date.now();
  while (Date.now() - start < 3000) {
    const rows = await ctx.prisma.outboxEvent.findMany({
      where: { eventType },
      orderBy: { createdAt: "desc" },
    });
    if (rows.length >= minCount) {
      const row = rows[0]!;
      const sealed = (row.payloadJson as { sealed: string }).sealed;
      return openPayload<AuthEmailEvent>(sealed, OUTBOX_KEY, row.id);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for outbox event ${eventType}`);
}

function extractToken(url: string): string {
  const parsed = new URL(url);
  const token = parsed.searchParams.get("token");
  if (!token) throw new Error(`Missing token in URL: ${url}`);
  return token;
}

function hasTokenKeyDeep(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasTokenKeyDeep);
  if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "token" || hasTokenKeyDeep(v)) return true;
    }
  }
  return false;
}

function shapeSignature(value: unknown): unknown {
  if (value === null) return "null";
  if (Array.isArray(value)) return value.map(shapeSignature);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = shapeSignature((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return typeof value;
}

describe("customer authentication", () => {
  let ctx: TestContext;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    ctx = await createTestContext();
    const env = makeEnv(0);
    const customerAuth = createCustomerAuth({
      env,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    app = createApp({
      env,
      logger: silentLogger,
      customerAuth,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function signUpAndVerify(email: string, password = "StrongPassword123!", name = "Asha") {
    const res = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name, email, password });
    expect(res.status).toBe(200);

    const event = await waitForOutboxEvent(ctx, "customer.verify-email");
    expect(event.type).toBe("customer.verify-email");
    if (event.type !== "customer.verify-email") throw new Error("unexpected");
    expect(event.url.startsWith(`${STOREFRONT_ORIGIN}/verify-email?token=`)).toBe(true);

    const token = extractToken(event.url);
    const verifyRes = await request(app).get(
      `/api/v1/auth/verify-email?token=${encodeURIComponent(token)}`,
    );
    expect(verifyRes.status).toBe(200);
    return { res, token };
  }

  it("completes sign-up -> verify -> login -> GET /me with clean HttpOnly cookie and no token in JSON", async () => {
    await signUpAndVerify("asha@example.com");

    const loginRes = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "asha@example.com", password: "StrongPassword123!" });

    expect(loginRes.status).toBe(200);
    expect(loginRes.headers["cache-control"]).toBe("no-store");
    expect(hasTokenKeyDeep(loginRes.body)).toBe(false);

    const setCookies = loginRes.headers["set-cookie"] as unknown as string[];
    const sessionCookie = setCookies.find((c) => c.startsWith("aec_cust"));
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);

    const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");

    const sessionRes = await request(app)
      .get("/api/v1/auth/get-session")
      .set("Cookie", cookieHeader);
    expect(sessionRes.status).toBe(200);
    expect(hasTokenKeyDeep(sessionRes.body)).toBe(false);

    const meRes = await request(app).get("/api/v1/me").set("Cookie", cookieHeader);
    expect(meRes.status).toBe(200);
    expect(meRes.headers["cache-control"]).toBe("no-store");
    expect(meRes.body.email).toBe("asha@example.com");
    expect(meRes.body.name).toBe("Asha");
  });

  it("blocks unverified login with EMAIL_NOT_VERIFIED and returns identical bodies for wrong password vs unknown email", async () => {
    await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "Asha", email: "asha@example.com", password: "StrongPassword123!" });

    const unverifiedRes = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "asha@example.com", password: "StrongPassword123!" });
    expect(unverifiedRes.status).toBe(403);
    expect(unverifiedRes.body.error.code).toBe("EMAIL_NOT_VERIFIED");

    const wrongPwRes = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "asha@example.com", password: "WrongPassword999!" });

    const unknownRes = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "nobody@example.com", password: "WrongPassword999!" });

    expect(wrongPwRes.status).toBe(401);
    expect(unknownRes.status).toBe(401);
    expect(wrongPwRes.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(unknownRes.body.error.code).toBe("INVALID_CREDENTIALS");
    expect({ ...wrongPwRes.body.error, requestId: "x" }).toEqual({
      ...unknownRes.body.error,
      requestId: "x",
    });
  });

  it("prevents enumeration on sign-up and notifies existing user via outbox", async () => {
    const first = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "Asha", email: "asha@example.com", password: "StrongPassword123!" });
    await waitForOutboxEvent(ctx, "customer.verify-email");

    const second = await request(app)
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ name: "Asha", email: "asha@example.com", password: "AnotherPassword123!" });

    expect(first.status).toBe(second.status);
    expect(shapeSignature(first.body)).toEqual(shapeSignature(second.body));

    const notice = await waitForOutboxEvent(ctx, "customer.signup-attempt");
    expect(notice.type).toBe("customer.signup-attempt");
    expect(notice.to).toBe("asha@example.com");
  });

  it("returns identical reset responses, revokes old sessions on reset, and makes reset tokens single-use", async () => {
    await signUpAndVerify("asha@example.com");

    const loginRes = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "asha@example.com", password: "StrongPassword123!" });
    const oldCookie = (loginRes.headers["set-cookie"] as unknown as string[])
      .map((c) => c.split(";")[0])
      .join("; ");

    const knownReset = await request(app)
      .post("/api/v1/auth/request-password-reset")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "asha@example.com" });
    const unknownReset = await request(app)
      .post("/api/v1/auth/request-password-reset")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "nobody@example.com" });

    expect(knownReset.status).toBe(unknownReset.status);
    expect(knownReset.body).toEqual(unknownReset.body);

    const resetEvent = await waitForOutboxEvent(ctx, "customer.reset-password");
    if (resetEvent.type !== "customer.reset-password") throw new Error("unexpected");
    expect(resetEvent.url.startsWith(`${STOREFRONT_ORIGIN}/reset-password?token=`)).toBe(true);
    const token = extractToken(resetEvent.url);

    const resetRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ newPassword: "NewStrongPassword456!", token });
    expect(resetRes.status).toBe(200);

    // Old session revoked
    const meRes = await request(app).get("/api/v1/me").set("Cookie", oldCookie);
    expect(meRes.status).toBe(401);

    // Token reuse rejected
    const reuseRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ newPassword: "AnotherPassword789!", token });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error.code).toBe("INVALID_TOKEN");
  });

  it("normalizes emails with capitals/spaces and shares rate-limit buckets", async () => {
    await signUpAndVerify(" Asha@Example.com ");

    const user = await ctx.prisma.user.findUnique({ where: { email: "asha@example.com" } });
    expect(user).not.toBeNull();

    for (let i = 0; i < 4; i += 1) {
      const r = await request(app)
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", STOREFRONT_ORIGIN)
        .send({ email: "  ASHA@example.com ", password: "WrongPassword1!" });
      expect(r.status).toBe(401);
    }
    const fifth = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "asha@example.com", password: "WrongPassword1!" });
    expect(fifth.status).toBe(401);

    const sixth = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "asha@example.com", password: "WrongPassword1!" });
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.code).toBe("RATE_LIMITED");
    expect(Number(sixth.headers["retry-after"])).toBeGreaterThanOrEqual(1);
  });

  it("returns 404 for unlisted Better Auth routes and 204 for CORS preflight", async () => {
    for (const path of ["/change-password", "/update-user", "/list-sessions", "/invented"]) {
      const res = await request(app)
        .post(`/api/v1/auth${path}`)
        .set("Origin", STOREFRONT_ORIGIN)
        .send({});
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }

    const preflight = await request(app)
      .options("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .set("Access-Control-Request-Method", "POST");
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(STOREFRONT_ORIGIN);
    expect(preflight.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("rejects wrong or missing Origin on POST with 403 CSRF_INVALID", async () => {
    const evil = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", "https://evil.example")
      .send({ email: "a@example.com", password: "StrongPassword123!" });
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe("CSRF_INVALID");

    const missing = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .send({ email: "a@example.com", password: "StrongPassword123!" });
    expect(missing.status).toBe(403);
    expect(missing.body.error.code).toBe("CSRF_INVALID");
  });

  it("ignores spoofed X-Forwarded-For when TRUST_PROXY_HOPS=0 and honors it when TRUST_PROXY_HOPS=1", async () => {
    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", STOREFRONT_ORIGIN)
        .set("X-Forwarded-For", `203.0.113.${i + 1}`)
        .send({ email: "spoof@example.com", password: "WrongPassword1!" });
    }
    const blocked = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .set("X-Forwarded-For", "203.0.113.99")
      .send({ email: "spoof@example.com", password: "WrongPassword1!" });
    expect(blocked.status).toBe(429);

    await ctx.redis.flushdb();
    const proxiedEnv = makeEnv(1);
    const proxiedAuth = createCustomerAuth({
      env: proxiedEnv,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    const proxiedApp = createApp({
      env: proxiedEnv,
      logger: silentLogger,
      customerAuth: proxiedAuth,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });

    for (let i = 0; i < 5; i += 1) {
      await request(proxiedApp)
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", STOREFRONT_ORIGIN)
        .set("X-Forwarded-For", "198.51.100.1")
        .send({ email: "spoof@example.com", password: "WrongPassword1!" });
    }
    const secondIp = await request(proxiedApp)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .set("X-Forwarded-For", "198.51.100.2")
      .send({ email: "spoof@example.com", password: "WrongPassword1!" });
    expect(secondIp.status).toBe(401);
  });

  it("never lets customer A read customer B from /me even with ?id=", async () => {
    const a = await signUpAndVerify("a@example.com", "StrongPassword123!", "Alice");
    const b = await signUpAndVerify("b@example.com", "StrongPassword123!", "Bob");
    const bId = b.res.body.user.id as string;
    expect(a.res.body.user.id).not.toBe(bId);

    const loginA = await request(app)
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", STOREFRONT_ORIGIN)
      .send({ email: "a@example.com", password: "StrongPassword123!" });
    const cookieA = (loginA.headers["set-cookie"] as unknown as string[])
      .map((c) => c.split(";")[0])
      .join("; ");

    const meRes = await request(app).get(`/api/v1/me?id=${bId}`).set("Cookie", cookieA);
    expect(meRes.status).toBe(200);
    expect(meRes.body.email).toBe("a@example.com");
    expect(meRes.body.id).toBe(a.res.body.user.id);
  });
});
