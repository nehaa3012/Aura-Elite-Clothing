import { hash, verify } from "@node-rs/argon2";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins/two-factor";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { generateUuidV7 } from "@aura/utils";
import { createTestContext, type TestContext } from "./harness.js";

const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

const passwordConfig = {
  hash: (password: string) => hash(password, ARGON2_OPTIONS),
  verify: ({ hash: passwordHash, password }: { hash: string; password: string }) =>
    verify(passwordHash, password),
};

describe("Better Auth 1.7.31 + Prisma 7 + PostgreSQL proof", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  afterAll(async () => {
    await ctx.close();
  });

  function buildCustomerAuth() {
    return betterAuth({
      baseURL: "http://localhost:4000",
      basePath: "/api/v1/auth",
      secret: "customer-proof-secret-32-chars-minimum!",
      database: prismaAdapter(ctx.prisma, {
        provider: "postgresql",
        transaction: true,
      }),
      emailAndPassword: {
        enabled: true,
        password: passwordConfig,
      },
      advanced: {
        cookiePrefix: "aec_cust",
        database: {
          generateId: () => generateUuidV7(),
        },
      },
      telemetry: { enabled: false },
    });
  }

  function buildStaffAuth() {
    return betterAuth({
      baseURL: "http://localhost:4000",
      basePath: "/api/v1/admin/auth",
      secrets: [{ version: 1, value: "staff-proof-secret-32-chars-minimum-v1!" }],
      database: prismaAdapter(ctx.prisma, {
        provider: "postgresql",
        transaction: true,
      }),
      user: { modelName: "staffUser" },
      session: { modelName: "staffSession" },
      account: { modelName: "staffAccount" },
      verification: { modelName: "staffVerification" },
      emailAndPassword: {
        enabled: true,
        password: passwordConfig,
      },
      plugins: [
        twoFactor({
          issuer: "Aura Elite Clothing",
          twoFactorTable: "staffTwoFactor",
        }),
      ],
      advanced: {
        cookiePrefix: "aec_admin",
        database: {
          generateId: () => generateUuidV7(),
        },
      },
      telemetry: { enabled: false },
    });
  }

  it("stores a customer in users with a UUIDv7 id", async () => {
    const customerAuth = buildCustomerAuth();
    const res = await customerAuth.api.signUpEmail({
      body: {
        name: "Asha Rao",
        email: "asha@example.com",
        password: "StrongPassword123!",
      },
    });

    expect(res.user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(await ctx.prisma.user.count()).toBe(1);
    expect(await ctx.prisma.staffUser.count()).toBe(0);
  });

  it("stores staff, sessions and two-factor rows only in staff_ tables", async () => {
    const staffAuth = buildStaffAuth();
    const signUpRes = await staffAuth.api.signUpEmail({
      asResponse: true,
      body: {
        name: "Admin One",
        email: "admin@auraelite.local",
        password: "AdminStrongPassword123!",
      },
    });
    expect(signUpRes.status).toBe(200);
    const cookie = signUpRes.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");

    const enableRes = await staffAuth.api.enableTwoFactor({
      headers: new Headers({ cookie }),
      body: { password: "AdminStrongPassword123!" },
    });
    expect(enableRes.totpURI).toContain("otpauth://totp/");

    expect(await ctx.prisma.user.count()).toBe(0);
    expect(await ctx.prisma.session.count()).toBe(0);
    expect(await ctx.prisma.staffUser.count()).toBe(1);
    expect(await ctx.prisma.staffSession.count()).toBe(1);
    expect(await ctx.prisma.staffTwoFactor.count()).toBe(1);
  });

  it("hashes passwords with Argon2id", async () => {
    const customerAuth = buildCustomerAuth();
    await customerAuth.api.signUpEmail({
      body: {
        name: "Asha Rao",
        email: "asha@example.com",
        password: "StrongPassword123!",
      },
    });

    const account = await ctx.prisma.account.findFirstOrThrow();
    expect(account.password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it("rejects an email with capitals or outer spaces at the database", async () => {
    const insertUserRow = (email: string) =>
      ctx.prisma.user.create({
        data: {
          id: generateUuidV7(),
          name: "Bad Email",
          email,
        },
      });

    await expect(insertUserRow("Asha@Example.com")).rejects.toThrow();
    await expect(insertUserRow(" asha@example.com")).rejects.toThrow();

    const insertStaffRow = (email: string) =>
      ctx.prisma.staffUser.create({
        data: {
          id: generateUuidV7(),
          name: "Bad Staff Email",
          email,
        },
      });

    await expect(insertStaffRow("Admin@Example.com")).rejects.toThrow();
    await expect(insertStaffRow("admin@example.com ")).rejects.toThrow();
  });

  it("refuses to update or delete an audit row", async () => {
    const row = await ctx.prisma.auditLog.create({
      data: {
        id: generateUuidV7(),
        actorStaffId: null,
        action: "staff.bootstrap",
        entityType: "staff_user",
        entityId: generateUuidV7(),
      },
    });

    await expect(
      ctx.prisma.auditLog.update({
        where: { id: row.id },
        data: { action: "tampered" },
      }),
    ).rejects.toThrow(/append-only/);

    await expect(
      ctx.prisma.auditLog.delete({
        where: { id: row.id },
      }),
    ).rejects.toThrow(/append-only/);
  });
});
