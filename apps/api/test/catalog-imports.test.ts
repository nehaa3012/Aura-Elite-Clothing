import { Writable } from "node:stream";
import type { Response } from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadApiEnv } from "@aura/config";
import { importJobDtoSchema, presignCsvImportResponseSchema } from "@aura/contracts";
import { createLogger } from "@aura/logger";
import type { CatalogImportJobData, CatalogImportQueue } from "@aura/queue";
import type { StorageProvider } from "@aura/storage";
import { generateUuidV7 } from "@aura/utils";
import { createApp } from "../src/app.js";
import { createStaffAuth } from "../src/modules/auth/staff-auth.js";
import { streamCatalogCsvExport } from "../src/modules/catalog-imports/catalog-imports.service.js";
import { ADMIN_ORIGIN, OUTBOX_KEY, createActiveAdmin } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const silentLogger = createLogger({
  service: "api-catalog-imports-test",
  env: "test",
  level: "silent",
});

describe("admin catalog CSV import/export API", () => {
  let ctx: TestContext;
  let env: ReturnType<typeof loadApiEnv>;
  let app: ReturnType<typeof createApp>;
  let adminDeps: {
    env: ReturnType<typeof loadApiEnv>;
    prisma: TestContext["prisma"];
    redis: TestContext["redis"];
    logger: typeof silentLogger;
    staffAuth: ReturnType<typeof createStaffAuth>;
    catalogImportQueue: CatalogImportQueue;
    storage: StorageProvider;
  };
  let enqueuedJobs: Array<{ name: string; data: CatalogImportJobData; jobId?: string }>;
  let presignCalls: Array<{
    bucket: string;
    key: string;
    contentType: string;
    contentLength: number;
    expiresInSeconds: number;
  }>;

  beforeAll(async () => {
    ctx = await createTestContext();
    env = loadApiEnv({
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

    enqueuedJobs = [];
    presignCalls = [];
    const fakeQueue: CatalogImportQueue = {
      async add(name, data, opts) {
        enqueuedJobs.push({ name, data, jobId: opts?.jobId });
        return { id: opts?.jobId };
      },
      async close() {},
    };
    const fakeStorage: StorageProvider = {
      async createPresignedPut(input) {
        presignCalls.push(input);
        return {
          url: `http://localhost:9000/${input.bucket}/${input.key}?sig=test`,
          method: "PUT",
          headers: {
            "Content-Type": input.contentType,
            "Content-Length": String(input.contentLength),
          },
          expiresAt: new Date(Date.now() + input.expiresInSeconds * 1000).toISOString(),
        };
      },
      async getObjectBytesWithLimit() {
        throw new Error("not used");
      },
      async putImmutableObject() {},
      async deleteObject() {},
      getPublicUrl(key) {
        return `http://localhost:9000/aura-elite-media/${key}`;
      },
    };

    const staffAuth = createStaffAuth({
      env,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    adminDeps = {
      env,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
      staffAuth,
      catalogImportQueue: fakeQueue,
      storage: fakeStorage,
    };

    app = createApp({
      env,
      logger: silentLogger,
      staffAuth,
      adminDeps,
      healthChecks: {
        pingDatabase: async () => {},
        pingRedis: async () => {},
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.reset();
    enqueuedJobs = [];
    presignCalls = [];
  });

  it("requires recent MFA step-up and uploads/pending/ storageKey prefix on POST /admin/products/import-csv", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "csv-admin@auraelite.test",
    });

    // Reject non-quarantine key
    const badKeyRes = await request(app)
      .post("/api/v1/admin/products/import-csv")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        storageKey: "media/product/evil.csv",
        originalFilename: "evil.csv",
      });
    expect(badKeyRes.status).toBe(400);
    expect(enqueuedJobs).toHaveLength(0);

    // Expire MFA recency (> 15 min)
    await ctx.prisma.staffSession.updateMany({
      where: { userId: admin.id },
      data: { mfaVerifiedAt: new Date(Date.now() - 20 * 60 * 1000) },
    });

    const staleMfaRes = await request(app)
      .post("/api/v1/admin/products/import-csv")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        storageKey: "uploads/pending/imports/batch-1.csv",
        originalFilename: "batch-1.csv",
      });
    expect(staleMfaRes.status).toBe(401);
    expect(staleMfaRes.body.error?.code).toBe("MFA_STEP_UP_REQUIRED");
  });

  it("creates ImportJob + audit log, enqueues jobId=importJobId, and retrieves job via GET /import-csv/:id", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "csv-owner@auraelite.test",
    });

    const createRes = await request(app)
      .post("/api/v1/admin/products/import-csv")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        storageKey: "uploads/pending/imports/spring-drop.csv",
        originalFilename: "spring-drop.csv",
      });

    expect(createRes.status).toBe(202);
    const created = importJobDtoSchema.parse(createRes.body);
    expect(created.status).toBe("PENDING");
    expect(created.originalFilename).toBe("spring-drop.csv");
    expect(created.requestedByStaffId).toBe(admin.id);

    expect(enqueuedJobs).toHaveLength(1);
    expect(enqueuedJobs[0]?.jobId).toBe(created.id);
    expect(enqueuedJobs[0]?.data).toEqual({ importJobId: created.id });

    const audit = await ctx.prisma.auditLog.findFirst({
      where: { entityType: "import_job", entityId: created.id, action: "catalog_import.requested" },
    });
    expect(audit).not.toBeNull();

    // Update row to simulate worker errors and verify GET /import-csv/:id is NOT swallowed by /products/:id
    await ctx.prisma.importJob.update({
      where: { id: created.id },
      data: {
        status: "COMPLETED_WITH_ERRORS",
        totalRows: 3,
        processedRows: 3,
        errorCount: 1,
        errorsJson: [{ row: 2, field: "sku", message: "Duplicate SKU" }],
        completedAt: new Date(),
      },
    });

    const getRes = await request(app)
      .get(`/api/v1/admin/products/import-csv/${created.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);

    expect(getRes.status).toBe(200);
    const fetched = importJobDtoSchema.parse(getRes.body);
    expect(fetched.status).toBe("COMPLETED_WITH_ERRORS");
    expect(fetched.errorCount).toBe(1);
    expect(fetched.errorsJson).toEqual([{ row: 2, field: "sku", message: "Duplicate SKU" }]);

    const notFoundRes = await request(app)
      .get(`/api/v1/admin/products/import-csv/${generateUuidV7()}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(notFoundRes.status).toBe(404);
  });

  it("streams CSV export with formula-injection neutralization and is not swallowed by /products/:id", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "csv-export@auraelite.test",
    });

    const category = await ctx.prisma.category.create({
      data: {
        id: generateUuidV7(),
        name: "Outerwear",
        slug: "outerwear",
        isActive: true,
      },
    });

    const warehouse = await ctx.prisma.warehouse.create({
      data: {
        id: generateUuidV7(),
        code: "BLR-01",
        name: "Bengaluru Hub",
        stateCode: "KA",
        postalCode: "560001",
        addressJson: { city: "Bengaluru" },
        isDefault: true,
        isActive: true,
      },
    });

    const product = await ctx.prisma.product.create({
      data: {
        id: generateUuidV7(),
        title: "=1+1",
        slug: "formula-test-coat",
        subtitle: "@SUM(A1)",
        status: "DRAFT",
        baseMrpPaise: 2500000n,
        baseSellingPricePaise: 1990000n,
        hsnCode: "+cmd",
        countryOfOrigin: "IN",
        genericName: "-1",
        manufacturerDetails: "\tfoo",
        netQuantity: "\rfoo",
        categories: {
          create: { categoryId: category.id, isPrimary: true },
        },
      },
    });

    const variant = await ctx.prisma.productVariant.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        sku: "AE-FORMULA-01",
        combinationHash: "0".repeat(64),
        titleSuffix: "Obsidian / M",
        mrpPaise: 2500000n,
        sellingPricePaise: 1990000n,
        weightGrams: 850,
        isActive: true,
      },
    });

    await ctx.prisma.inventoryLevel.create({
      data: {
        id: generateUuidV7(),
        warehouseId: warehouse.id,
        variantId: variant.id,
        onHandSellable: 7,
        reserved: 0,
        damaged: 0,
      },
    });

    const exportRes = await request(app)
      .get("/api/v1/admin/products/export-csv")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);

    expect(exportRes.status).toBe(200);
    expect(exportRes.headers["content-type"]).toContain("text/csv");
    expect(exportRes.headers["content-disposition"]).toContain("aura-catalog-export.csv");
    expect(exportRes.headers["cache-control"]).toBe("no-store");

    const text = exportRes.text;
    expect(text).toContain("'=1+1");
    expect(text).toContain("'@SUM(A1)");
    expect(text).toContain("'+cmd");
    expect(text).toContain("'-1");
    expect(text).toContain("'\tfoo");
    expect(text).toContain("'\rfoo");
    expect(text).toContain("AE-FORMULA-01");
    expect(text).toContain(",7,INR");
  });

  it("stops cleanly without hanging when client disconnects mid-export", async () => {
    const product = await ctx.prisma.product.create({
      data: {
        id: generateUuidV7(),
        title: "Disconnect Test Coat",
        slug: "disconnect-test-coat",
        status: "DRAFT",
        baseMrpPaise: 100000n,
        baseSellingPricePaise: 90000n,
        countryOfOrigin: "IN",
      },
    });

    const headers = new Map<string, string>();
    const fakeRes = Object.assign(
      new Writable({
        write(_chunk, _enc, cb) {
          // Simulate abrupt client disconnect synchronously on first write
          cb();
          fakeRes.destroy();
        },
      }),
      {
        headersSent: false,
        setHeader(name: string, value: string) {
          headers.set(name.toLowerCase(), value);
          return fakeRes;
        },
      },
    ) as unknown as Response;

    let findManyCalls = 0;
    const realFindMany = ctx.prisma.product.findMany.bind(ctx.prisma);
    const spyPrisma = {
      warehouse: { findFirst: ctx.prisma.warehouse.findFirst.bind(ctx.prisma) },
      product: {
        findMany: vi.fn(async (args: Parameters<typeof realFindMany>[0]) => {
          findManyCalls += 1;
          // Return 200 duplicate-shaped items on batch 1 to force a nextCursor loop check
          if (findManyCalls === 1) {
            const rows = await realFindMany(args);
            const base = rows[0]!;
            return Array.from({ length: 200 }, (_, i) => ({
              ...base,
              id:
                i === 199
                  ? product.id
                  : `${String(i).padStart(8, "0")}-0000-0000-0000-000000000000`,
            }));
          }
          return [];
        }),
      },
    };

    await expect(
      streamCatalogCsvExport(
        {
          ...adminDeps,
          prisma: spyPrisma as unknown as typeof ctx.prisma,
        },
        {},
        fakeRes,
      ),
    ).resolves.toBeUndefined();

    // Disconnect on batch 1 stops pagination before issuing batch 2
    expect(findManyCalls).toBe(1);
    expect(fakeRes.destroyed).toBe(true);
  });

  it("handles mid-stream DB error without uncaught stringifier 'error' event or hanging", async () => {
    const product = await ctx.prisma.product.create({
      data: {
        id: generateUuidV7(),
        title: "Midstream Error Coat",
        slug: "midstream-error-coat",
        status: "DRAFT",
        baseMrpPaise: 100000n,
        baseSellingPricePaise: 90000n,
        countryOfOrigin: "IN",
      },
    });

    const fakeRes = Object.assign(
      new Writable({
        write(_chunk, _enc, cb) {
          fakeRes.headersSent = true;
          cb();
        },
      }),
      {
        headersSent: false,
        setHeader() {
          return fakeRes;
        },
      },
    ) as unknown as Response;

    let findManyCalls = 0;
    const realFindMany = ctx.prisma.product.findMany.bind(ctx.prisma);
    const spyPrisma = {
      warehouse: { findFirst: ctx.prisma.warehouse.findFirst.bind(ctx.prisma) },
      product: {
        findMany: vi.fn(async (args: Parameters<typeof realFindMany>[0]) => {
          findManyCalls += 1;
          if (findManyCalls === 1) {
            const rows = await realFindMany(args);
            const base = rows[0]!;
            return Array.from({ length: 200 }, (_, i) => ({
              ...base,
              id:
                i === 199
                  ? product.id
                  : `${String(i).padStart(8, "0")}-0000-0000-0000-000000000000`,
            }));
          }
          throw new Error("DB connection lost mid-export");
        }),
      },
    };

    await expect(
      streamCatalogCsvExport(
        {
          ...adminDeps,
          prisma: spyPrisma as unknown as typeof ctx.prisma,
        },
        {},
        fakeRes,
      ),
    ).resolves.toBeUndefined();

    expect(findManyCalls).toBe(2);
    expect(fakeRes.destroyed).toBe(true);
  });

  it("presigns private CSV import uploads with recent MFA and writes audit log", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "csv-presign@auraelite.test",
    });

    const res = await request(app)
      .post("/api/v1/admin/products/import-csv/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        originalFilename: "catalog.csv",
        contentType: "text/csv",
        sizeBytes: 1024,
      });

    expect(res.status).toBe(201);
    const parsed = presignCsvImportResponseSchema.parse(res.body);
    expect(parsed.storageKey).toMatch(/^uploads\/pending\/imports\/.+\.csv$/);
    expect(parsed.headers["Content-Type"]).toBe("text/csv");
    expect(presignCalls).toHaveLength(1);
    expect(presignCalls[0]?.bucket).toBe("aura-elite-private");

    const auditRow = await ctx.prisma.auditLog.findFirst({
      where: { action: "catalog_import.presigned", actorStaffId: admin.id },
    });
    expect(auditRow).not.toBeNull();
  });
});
