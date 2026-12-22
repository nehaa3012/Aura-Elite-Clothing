import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadApiEnv } from "@aura/config";
import {
  confirmMediaResponseSchema,
  mediaAssetDtoSchema,
  presignMediaResponseSchema,
  productMediaItemSchema,
  productMediaListResponseSchema,
} from "@aura/contracts";
import { createLogger } from "@aura/logger";
import type { MediaValidationJobData, MediaValidationQueue } from "@aura/queue";
import type { PresignedPutInput, StorageProvider } from "@aura/storage";
import { generateUuidV7 } from "@aura/utils";
import { createApp } from "../src/app.js";
import { createStaffAuth } from "../src/modules/auth/staff-auth.js";
import { ADMIN_ORIGIN, OUTBOX_KEY, createActiveAdmin } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const silentLogger = createLogger({
  service: "api-admin-media-test",
  env: "test",
  level: "silent",
});

const PUBLIC_BUCKET = "aura-elite-media";
const PRIVATE_BUCKET = "aura-elite-private";

describe("admin media presign (quarantine), confirm, metadata, and color-scoped attachment API", () => {
  let ctx: TestContext;
  let env: ReturnType<typeof loadApiEnv>;
  let app: ReturnType<typeof createApp>;
  let adminDeps: {
    env: ReturnType<typeof loadApiEnv>;
    prisma: TestContext["prisma"];
    redis: TestContext["redis"];
    logger: typeof silentLogger;
    staffAuth: ReturnType<typeof createStaffAuth>;
    storage: StorageProvider;
    mediaQueue: MediaValidationQueue;
  };

  let presignCalls: PresignedPutInput[];
  let enqueuedJobs: Array<{ name: string; data: MediaValidationJobData; jobId?: string }>;
  let queueAddImpl:
    | ((name: string, data: MediaValidationJobData, opts?: { jobId?: string }) => Promise<unknown>)
    | null;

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
      S3_BUCKET: PUBLIC_BUCKET,
      S3_PRIVATE_BUCKET: PRIVATE_BUCKET,
      S3_ACCESS_KEY: "test-access-key",
      S3_SECRET_KEY: "test-secret-key",
      S3_PUBLIC_BASE_URL: "http://localhost:9000/aura-elite-media",
      STOREFRONT_URL: "http://localhost:3000",
      ADMIN_URL: ADMIN_ORIGIN,
      API_URL: "http://localhost:4000",
    });

    presignCalls = [];
    enqueuedJobs = [];
    queueAddImpl = null;

    const fakeStorage: StorageProvider = {
      async createPresignedPut(input) {
        presignCalls.push(input);
        return {
          url: `http://localhost:9000/${input.bucket}/${input.key}?X-Amz-Signature=test`,
          method: "PUT",
          headers: {
            "Content-Type": input.contentType,
            "Content-Length": String(input.contentLength),
          },
          expiresAt: new Date(Date.now() + input.expiresInSeconds * 1000).toISOString(),
        };
      },
      getObjectBytesWithLimit: vi.fn(),
      putImmutableObject: vi.fn(),
      deleteObject: vi.fn(),
      getPublicUrl: (key) => `http://localhost:9000/${PUBLIC_BUCKET}/${key}`,
    };

    const fakeMediaQueue: MediaValidationQueue = {
      async add(name, data, opts) {
        if (queueAddImpl) {
          return queueAddImpl(name, data, opts);
        }
        enqueuedJobs.push({ name, data, jobId: opts?.jobId });
        return { id: opts?.jobId };
      },
      async close() {},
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
      storage: fakeStorage,
      mediaQueue: fakeMediaQueue,
    };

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
    presignCalls = [];
    enqueuedJobs = [];
    queueAddImpl = null;
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function seedProduct(slug = "noir-silk-shirt") {
    return ctx.prisma.product.create({
      data: {
        id: generateUuidV7(),
        title: `Product ${slug}`,
        slug,
        baseMrpPaise: 499900n,
        baseSellingPricePaise: 399900n,
        currency: "INR",
      },
    });
  }

  async function seedColorValue(code = "obsidian", label = "Obsidian", swatchHex = "#111111") {
    const attr = await ctx.prisma.attribute.upsert({
      where: { code: "color" },
      update: {},
      create: {
        id: generateUuidV7(),
        code: "color",
        name: "Color",
        displayType: "SWATCH",
        isVariantAxis: true,
      },
    });
    return ctx.prisma.attributeValue.create({
      data: {
        id: generateUuidV7(),
        attributeId: attr.id,
        code,
        label,
        swatchHex,
      },
    });
  }

  async function seedVariant(productId: string, sku: string) {
    return ctx.prisma.productVariant.create({
      data: {
        id: generateUuidV7(),
        productId,
        sku,
        combinationHash: generateUuidV7().replaceAll("-", "").padEnd(64, "0"),
        titleSuffix: sku,
        mrpPaise: 499900n,
        sellingPricePaise: 399900n,
        currency: "INR",
        weightGrams: 320,
      },
    });
  }

  async function seedMediaAsset(overrides: {
    assetType?: "IMAGE" | "VIDEO" | "GLB_MODEL" | "SEQUENCE_MANIFEST";
    mimeType?: string;
    sizeBytes?: bigint;
    validationStatus?: "PENDING" | "PROCESSING" | "READY" | "REJECTED";
    storageKey?: string;
    cdnUrl?: string | null;
    posterAssetId?: string | null;
    validationError?: string | null;
    metadataJson?: object | null;
  }) {
    const id = generateUuidV7();
    const assetType = overrides.assetType ?? "IMAGE";
    const status = overrides.validationStatus ?? "READY";
    const ext = assetType === "GLB_MODEL" ? ".glb" : assetType === "VIDEO" ? ".mp4" : ".webp";
    const storageKey =
      overrides.storageKey ??
      (status === "READY"
        ? `media/test/${id}${ext}`
        : `uploads/pending/${generateUuidV7()}/GALLERY_PRIMARY/${id}${ext}`);
    return ctx.prisma.mediaAsset.create({
      data: {
        id,
        storageKey,
        cdnUrl:
          overrides.cdnUrl !== undefined
            ? overrides.cdnUrl
            : status === "READY"
              ? `http://localhost:9000/${PUBLIC_BUCKET}/${storageKey}`
              : null,
        assetType,
        mimeType:
          overrides.mimeType ??
          (assetType === "GLB_MODEL"
            ? "model/gltf-binary"
            : assetType === "VIDEO"
              ? "video/mp4"
              : "image/webp"),
        sizeBytes: overrides.sizeBytes ?? 12345n,
        validationStatus: status,
        validationError: overrides.validationError ?? null,
        posterAssetId: overrides.posterAssetId ?? null,
        ...(overrides.metadataJson !== undefined && overrides.metadataJson !== null
          ? { metadataJson: overrides.metadataJson }
          : {}),
      },
    });
  }

  it("rejects unauthenticated requests to /api/v1/admin/media/*", async () => {
    const product = await seedProduct();
    const res = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .send({
        productId: product.id,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 1024,
      });
    expect(res.status).toBe(401);
  });

  it("rejects SVG, HTML, and oversized uploads at presign without calling storage or creating DB rows", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media1@aura.local" });
    const product = await seedProduct();

    const svgRes = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: product.id,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/svg+xml",
        sizeBytes: 2048,
      });
    expect(svgRes.status).toBe(400);
    expect(svgRes.body.error.code).toBe("VALIDATION_ERROR");

    const htmlRes = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: product.id,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "text/html",
        sizeBytes: 1024,
      });
    expect(htmlRes.status).toBe(400);
    expect(htmlRes.body.error.code).toBe("VALIDATION_ERROR");

    const oversizedImgRes = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: product.id,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 10 * 1024 * 1024 + 1,
      });
    expect(oversizedImgRes.status).toBe(400);
    expect(oversizedImgRes.body.error.code).toBe("VALIDATION_ERROR");

    const oversizedGlbRes = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: product.id,
        role: "HERO_3D",
        assetType: "GLB_MODEL",
        mimeType: "model/gltf-binary",
        sizeBytes: 10 * 1024 * 1024 + 1,
      });
    expect(oversizedGlbRes.status).toBe(400);

    expect(presignCalls).toHaveLength(0);
    expect(await ctx.prisma.mediaAsset.count()).toBe(0);
  });

  it("presigns valid upload strictly into S3_PRIVATE_BUCKET (uploads/pending/...) and returns 404 for unknown product", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media2@aura.local" });
    const product = await seedProduct();

    const missingProductRes = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: generateUuidV7(),
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 4096,
      });
    expect(missingProductRes.status).toBe(404);
    expect(presignCalls).toHaveLength(0);

    const res = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: product.id,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 4096,
        altText: "Front studio shot",
      });

    expect(res.status).toBe(201);
    const body = presignMediaResponseSchema.parse(res.body);
    expect(body.method).toBe("PUT");
    expect(body.storageKey.startsWith("uploads/pending/")).toBe(true);
    expect(body.storageKey).toContain(product.id);
    expect(body.storageKey).toContain("GALLERY_PRIMARY");
    expect(body.storageKey).toContain(body.mediaAssetId);
    expect(body.storageKey.endsWith(".jpg")).toBe(true);
    expect(body.headers["Content-Type"]).toBe("image/jpeg");
    expect(body.headers["Content-Length"]).toBe("4096");

    expect(presignCalls).toHaveLength(1);
    expect(presignCalls[0]!.bucket).toBe(PRIVATE_BUCKET);
    expect(presignCalls[0]!.bucket).not.toBe(PUBLIC_BUCKET);
    expect(presignCalls[0]!.key).toBe(body.storageKey);
    expect(presignCalls[0]!.expiresInSeconds).toBe(300);

    const row = await ctx.prisma.mediaAsset.findUniqueOrThrow({ where: { id: body.mediaAssetId } });
    expect(row.validationStatus).toBe("PENDING");
    expect(row.cdnUrl).toBeNull();
    expect(row.metadataJson).toBeNull();
    expect(row.sizeBytes).toBe(4096n);
    expect(row.altText).toBe("Front studio shot");
  });

  it("handles concurrent and sequential double-confirm atomically with exactly 1 BullMQ job", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media3@aura.local" });
    const product = await seedProduct();

    const presignRes = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: product.id,
        role: "HERO_3D",
        assetType: "GLB_MODEL",
        mimeType: "model/gltf-binary",
        sizeBytes: 512_000,
        lodTier: "HERO",
      });
    expect(presignRes.status).toBe(201);
    const { mediaAssetId } = presignMediaResponseSchema.parse(presignRes.body);

    const [c1, c2] = await Promise.all([
      request(app)
        .post(`/api/v1/admin/media/${mediaAssetId}/confirm`)
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie),
      request(app)
        .post(`/api/v1/admin/media/${mediaAssetId}/confirm`)
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie),
    ]);

    const parsed = [
      confirmMediaResponseSchema.parse(c1.body),
      confirmMediaResponseSchema.parse(c2.body),
    ];
    const statuses = [c1.status, c2.status].sort();
    expect(statuses).toEqual([200, 202]);
    expect(parsed.filter((p) => p.enqueued)).toHaveLength(1);
    expect(parsed.filter((p) => !p.enqueued)).toHaveLength(1);
    expect(parsed.every((p) => p.validationStatus === "PROCESSING")).toBe(true);

    // Third sequential call also returns 200 without duplicating job
    const c3 = await request(app)
      .post(`/api/v1/admin/media/${mediaAssetId}/confirm`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(c3.status).toBe(200);
    expect(confirmMediaResponseSchema.parse(c3.body)).toMatchObject({
      id: mediaAssetId,
      validationStatus: "PROCESSING",
      enqueued: false,
    });

    expect(enqueuedJobs).toHaveLength(1);
    expect(enqueuedJobs[0]!.jobId).toBe(mediaAssetId);
    expect(enqueuedJobs[0]!.data).toEqual({
      mediaAssetId,
      productId: product.id,
      role: "HERO_3D",
    });

    // Missing asset returns 404
    const missingRes = await request(app)
      .post(`/api/v1/admin/media/${generateUuidV7()}/confirm`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(missingRes.status).toBe(404);
  });

  it("reverts asset back to PENDING if queue enqueue fails so retry succeeds", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media4@aura.local" });
    const product = await seedProduct();

    const presignRes = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: product.id,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/png",
        sizeBytes: 2048,
      });
    const { mediaAssetId } = presignMediaResponseSchema.parse(presignRes.body);

    queueAddImpl = async () => {
      throw new Error("Redis temporarily unavailable");
    };

    const failRes = await request(app)
      .post(`/api/v1/admin/media/${mediaAssetId}/confirm`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(failRes.status).toBe(500);

    const rowAfterFail = await ctx.prisma.mediaAsset.findUniqueOrThrow({
      where: { id: mediaAssetId },
    });
    expect(rowAfterFail.validationStatus).toBe("PENDING");

    // Retry succeeds cleanly once queue recovers
    queueAddImpl = null;
    const retryRes = await request(app)
      .post(`/api/v1/admin/media/${mediaAssetId}/confirm`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(retryRes.status).toBe(202);
    expect(confirmMediaResponseSchema.parse(retryRes.body).enqueued).toBe(true);
    expect(enqueuedJobs).toHaveLength(1);
  });

  it("polls GET /:id and updates hookCalibration strictly via PATCH /:id/metadata with audit log", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media5@aura.local" });
    const asset = await seedMediaAsset({
      assetType: "IMAGE",
      validationStatus: "READY",
      sizeBytes: 98765n,
      metadataJson: {
        isTemporaryPlaceholder: false,
        frameCount: 24,
      },
    });

    const getRes = await request(app)
      .get(`/api/v1/admin/media/${asset.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(getRes.status).toBe(200);
    const polled = mediaAssetDtoSchema.parse(getRes.body);
    expect(polled.id).toBe(asset.id);
    expect(polled.sizeBytes).toBe(98765);
    expect(polled.validationStatus).toBe("READY");

    const badMetaRes = await request(app)
      .patch(`/api/v1/admin/media/${asset.id}/metadata`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        hookCalibration: {
          hookX: 0.5,
          apexY: 0.12,
          widthScale: 1.0,
          needsSvgHook: true,
          unexpectedField: "nope",
        },
      });
    expect(badMetaRes.status).toBe(400);

    const patchRes = await request(app)
      .patch(`/api/v1/admin/media/${asset.id}/metadata`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        altText: "Calibrated rack image",
        hookCalibration: {
          hookX: 0.48,
          apexY: 0.08,
          widthScale: 1.12,
          needsSvgHook: true,
          svgHookTopPct: 4.5,
          svgHookHeightPct: 9.2,
          detailOrigin: "50% 28%",
          stageWidthFactor: 0.95,
        },
      });
    expect(patchRes.status).toBe(200);
    const updated = mediaAssetDtoSchema.parse(patchRes.body);
    expect(updated.altText).toBe("Calibrated rack image");
    expect(updated.metadataJson).toEqual({
      isTemporaryPlaceholder: false,
      frameCount: 24,
      hookCalibration: {
        hookX: 0.48,
        apexY: 0.08,
        widthScale: 1.12,
        needsSvgHook: true,
        svgHookTopPct: 4.5,
        svgHookHeightPct: 9.2,
        detailOrigin: "50% 28%",
        stageWidthFactor: 0.95,
      },
    });

    const audit = await ctx.prisma.auditLog.findFirst({
      where: { entityType: "media_asset", entityId: asset.id, action: "media.metadata_updated" },
    });
    expect(audit).not.toBeNull();
  });

  it("enforces POSTER_REQUIRED (422) for GLB_MODEL and VIDEO attach unless posterAssetId is a READY IMAGE", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media6@aura.local" });
    const product = await seedProduct();
    const glb = await seedMediaAsset({ assetType: "GLB_MODEL", validationStatus: "READY" });
    const video = await seedMediaAsset({ assetType: "VIDEO", validationStatus: "READY" });
    const pendingPoster = await seedMediaAsset({ assetType: "IMAGE", validationStatus: "PENDING" });
    const readyPoster = await seedMediaAsset({ assetType: "IMAGE", validationStatus: "READY" });
    const readyVideoNotImage = await seedMediaAsset({
      assetType: "VIDEO",
      validationStatus: "READY",
    });

    // GLB without poster -> 422 POSTER_REQUIRED
    const glbNoPoster = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: glb.id, role: "HERO_3D" });
    expect(glbNoPoster.status).toBe(422);
    expect(glbNoPoster.body.error.code).toBe("POSTER_REQUIRED");

    // VIDEO without poster -> 422 POSTER_REQUIRED
    const videoNoPoster = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: video.id, role: "LOOKBOOK_VIDEO" });
    expect(videoNoPoster.status).toBe(422);
    expect(videoNoPoster.body.error.code).toBe("POSTER_REQUIRED");

    // GLB with PENDING poster -> 422 POSTER_REQUIRED
    const glbPendingPoster = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: glb.id, role: "HERO_3D", posterAssetId: pendingPoster.id });
    expect(glbPendingPoster.status).toBe(422);
    expect(glbPendingPoster.body.error.code).toBe("POSTER_REQUIRED");

    // VIDEO with non-IMAGE poster -> 422 POSTER_REQUIRED
    const videoWrongPoster = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        mediaAssetId: video.id,
        role: "LOOKBOOK_VIDEO",
        posterAssetId: readyVideoNotImage.id,
      });
    expect(videoWrongPoster.status).toBe(422);
    expect(videoWrongPoster.body.error.code).toBe("POSTER_REQUIRED");

    // GLB with READY IMAGE poster -> 201
    const glbOk = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: glb.id, role: "HERO_3D", posterAssetId: readyPoster.id });
    expect(glbOk.status).toBe(201);
    const attached = productMediaItemSchema.parse(glbOk.body);
    expect(attached.mediaAsset.posterAssetId).toBe(readyPoster.id);

    const updatedGlb = await ctx.prisma.mediaAsset.findUniqueOrThrow({ where: { id: glb.id } });
    expect(updatedGlb.posterAssetId).toBe(readyPoster.id);
  });

  it("supports color-scoped attach, guards REJECTED/PENDING primary/duplicate primary/cross-product variant, reorders atomically, and blocks cross-product DELETE", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media7@aura.local" });
    const productA = await seedProduct("product-a");
    const productB = await seedProduct("product-b");
    const variantB = await seedVariant(productB.id, "B-BLK-M");
    const colorObsidian = await seedColorValue("obsidian", "Obsidian", "#111111");

    const img1 = await seedMediaAsset({ assetType: "IMAGE", validationStatus: "READY" });
    const img2 = await seedMediaAsset({ assetType: "IMAGE", validationStatus: "READY" });
    const pendingImg = await seedMediaAsset({ assetType: "IMAGE", validationStatus: "PENDING" });
    const rejectedImg = await seedMediaAsset({
      assetType: "IMAGE",
      validationStatus: "REJECTED",
      validationError: "Corrupt file",
    });

    // REJECTED asset -> 422 MEDIA_INVALID
    const rejectedRes = await request(app)
      .post(`/api/v1/admin/media/products/${productA.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: rejectedImg.id, role: "GALLERY_PRIMARY" });
    expect(rejectedRes.status).toBe(422);
    expect(rejectedRes.body.error.code).toBe("MEDIA_INVALID");

    // PENDING asset with isPrimary -> 422 MEDIA_NOT_READY
    const pendingPrimaryRes = await request(app)
      .post(`/api/v1/admin/media/products/${productA.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: pendingImg.id, role: "GALLERY_PRIMARY", isPrimary: true });
    expect(pendingPrimaryRes.status).toBe(422);
    expect(pendingPrimaryRes.body.error.code).toBe("MEDIA_NOT_READY");

    // Variant belonging to another product -> 404
    const crossVariantRes = await request(app)
      .post(`/api/v1/admin/media/products/${productA.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        mediaAssetId: img1.id,
        role: "GALLERY_PRIMARY",
        variantId: variantB.id,
      });
    expect(crossVariantRes.status).toBe(404);

    // Valid color-scoped primary attach (covers all sizes of obsidian without variantId)
    const attach1Res = await request(app)
      .post(`/api/v1/admin/media/products/${productA.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        mediaAssetId: img1.id,
        role: "GALLERY_PRIMARY",
        colorAttributeValueId: colorObsidian.id,
        isPrimary: true,
        sortOrder: 0,
      });
    expect(attach1Res.status).toBe(201);
    const pm1 = productMediaItemSchema.parse(attach1Res.body);
    expect(pm1.colorAttributeValueId).toBe(colorObsidian.id);
    expect(pm1.variantId).toBeNull();
    expect(pm1.isPrimary).toBe(true);

    // Duplicate primary for same (productId, colorAttributeValueId, role) -> 409 CONFLICT
    const dupPrimaryRes = await request(app)
      .post(`/api/v1/admin/media/products/${productA.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        mediaAssetId: img2.id,
        role: "GALLERY_PRIMARY",
        colorAttributeValueId: colorObsidian.id,
        isPrimary: true,
        sortOrder: 1,
      });
    expect(dupPrimaryRes.status).toBe(409);
    expect(dupPrimaryRes.body.error.code).toBe("CONFLICT");

    // Non-primary attach for same color -> 201
    const attach2Res = await request(app)
      .post(`/api/v1/admin/media/products/${productA.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        mediaAssetId: img2.id,
        role: "GALLERY_PRIMARY",
        colorAttributeValueId: colorObsidian.id,
        isPrimary: false,
        sortOrder: 1,
      });
    expect(attach2Res.status).toBe(201);
    const pm2 = productMediaItemSchema.parse(attach2Res.body);

    // Reorder rejects cross-product productMediaId -> 404
    const crossReorderRes = await request(app)
      .patch(`/api/v1/admin/media/products/${productB.id}/reorder`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        items: [{ productMediaId: pm1.id, sortOrder: 5 }],
      });
    expect(crossReorderRes.status).toBe(404);

    // Reorder + swap primary atomically inside productA
    const reorderRes = await request(app)
      .patch(`/api/v1/admin/media/products/${productA.id}/reorder`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        items: [
          { productMediaId: pm1.id, sortOrder: 2, isPrimary: false },
          { productMediaId: pm2.id, sortOrder: 0, isPrimary: true },
        ],
      });
    expect(reorderRes.status).toBe(200);
    const reordered = productMediaListResponseSchema.parse(reorderRes.body);
    expect(reordered.items.map((i) => i.id)).toEqual([pm2.id, pm1.id]);
    expect(reordered.items[0]!.isPrimary).toBe(true);
    expect(reordered.items[1]!.isPrimary).toBe(false);

    // Cross-product DELETE returns 404 and does NOT delete row
    const crossDeleteRes = await request(app)
      .delete(`/api/v1/admin/media/products/${productB.id}/${pm1.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(crossDeleteRes.status).toBe(404);
    expect(await ctx.prisma.productMedia.findUnique({ where: { id: pm1.id } })).not.toBeNull();

    // Valid DELETE returns 204 and writes audit log
    const deleteRes = await request(app)
      .delete(`/api/v1/admin/media/products/${productA.id}/${pm1.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(deleteRes.status).toBe(204);
    expect(await ctx.prisma.productMedia.findUnique({ where: { id: pm1.id } })).toBeNull();

    const audits = await ctx.prisma.auditLog.findMany({
      where: {
        action: {
          in: ["product_media.attached", "product_media.reordered", "product_media.detached"],
        },
      },
    });
    expect(audits.map((a) => a.action).sort()).toEqual([
      "product_media.attached",
      "product_media.attached",
      "product_media.detached",
      "product_media.reordered",
    ]);
  });

  it("blocks reorder promoting PENDING (422 MEDIA_NOT_READY) or REJECTED (422 MEDIA_INVALID) assets to primary", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media8@aura.local" });
    const product = await seedProduct("reorder-guard-product");
    const pendingAsset = await seedMediaAsset({ assetType: "IMAGE", validationStatus: "PENDING" });
    const rejectedAsset = await seedMediaAsset({ assetType: "IMAGE", validationStatus: "READY" });

    const pendingAttach = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: pendingAsset.id, role: "GALLERY_PRIMARY", isPrimary: false });
    expect(pendingAttach.status).toBe(201);
    const pendingPm = productMediaItemSchema.parse(pendingAttach.body);

    const rejectedAttach = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: rejectedAsset.id, role: "GALLERY_SECONDARY", isPrimary: false });
    expect(rejectedAttach.status).toBe(201);
    const rejectedPm = productMediaItemSchema.parse(rejectedAttach.body);

    // Transition attached asset to REJECTED (e.g. post-validation rejection) to guard reorder promotion
    await ctx.prisma.mediaAsset.update({
      where: { id: rejectedAsset.id },
      data: { validationStatus: "REJECTED", validationError: "Marked invalid" },
    });

    const pendingPrimaryRes = await request(app)
      .patch(`/api/v1/admin/media/products/${product.id}/reorder`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        items: [{ productMediaId: pendingPm.id, sortOrder: 0, isPrimary: true }],
      });
    expect(pendingPrimaryRes.status).toBe(422);
    expect(pendingPrimaryRes.body.error.code).toBe("MEDIA_NOT_READY");

    const rejectedPrimaryRes = await request(app)
      .patch(`/api/v1/admin/media/products/${product.id}/reorder`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        items: [{ productMediaId: rejectedPm.id, sortOrder: 0, isPrimary: true }],
      });
    expect(rejectedPrimaryRes.status).toBe(422);
    expect(rejectedPrimaryRes.body.error.code).toBe("MEDIA_INVALID");
  });

  it("blocks PATCH /:id/metadata clearing posterAssetId on an attached GLB_MODEL (422 POSTER_REQUIRED)", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media9@aura.local" });
    const product = await seedProduct("poster-clear-guard");
    const poster = await seedMediaAsset({ assetType: "IMAGE", validationStatus: "READY" });
    const glb = await seedMediaAsset({
      assetType: "GLB_MODEL",
      validationStatus: "READY",
      posterAssetId: poster.id,
    });

    // Unattached GLB allows clearing posterAssetId
    const clearUnattached = await request(app)
      .patch(`/api/v1/admin/media/${glb.id}/metadata`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ posterAssetId: null });
    expect(clearUnattached.status).toBe(200);
    expect(mediaAssetDtoSchema.parse(clearUnattached.body).posterAssetId).toBeNull();

    // Re-attach with READY poster
    const attachRes = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ mediaAssetId: glb.id, role: "HERO_3D", posterAssetId: poster.id });
    expect(attachRes.status).toBe(201);

    // Attached GLB refuses clearing posterAssetId
    const clearAttached = await request(app)
      .patch(`/api/v1/admin/media/${glb.id}/metadata`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ posterAssetId: null });
    expect(clearAttached.status).toBe(422);
    expect(clearAttached.body.error.code).toBe("POSTER_REQUIRED");

    const unchanged = await ctx.prisma.mediaAsset.findUniqueOrThrow({ where: { id: glb.id } });
    expect(unchanged.posterAssetId).toBe(poster.id);
  });

  it("writes media.presigned and exactly one media.confirmed audit log across double-confirm", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media10@aura.local" });
    const product = await seedProduct("audit-presign-confirm");

    const presignRes = await request(app)
      .post("/api/v1/admin/media/presign")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        productId: product.id,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 2048,
      });
    expect(presignRes.status).toBe(201);
    const { mediaAssetId } = presignMediaResponseSchema.parse(presignRes.body);

    const [c1, c2] = await Promise.all([
      request(app)
        .post(`/api/v1/admin/media/${mediaAssetId}/confirm`)
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie),
      request(app)
        .post(`/api/v1/admin/media/${mediaAssetId}/confirm`)
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie),
    ]);
    expect([c1.status, c2.status].sort()).toEqual([200, 202]);

    const presignAudits = await ctx.prisma.auditLog.findMany({
      where: { entityType: "media_asset", entityId: mediaAssetId, action: "media.presigned" },
    });
    expect(presignAudits).toHaveLength(1);
    expect(presignAudits[0]!.actorStaffId).toBe(admin.id);

    const confirmAudits = await ctx.prisma.auditLog.findMany({
      where: { entityType: "media_asset", entityId: mediaAssetId, action: "media.confirmed" },
    });
    expect(confirmAudits).toHaveLength(1);
    expect(confirmAudits[0]!.actorStaffId).toBe(admin.id);
  });

  it("rejects non-color attribute values for colorAttributeValueId and blocks detaching the last primary image of an ACTIVE product", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "media11@aura.local" });
    const cat = await ctx.prisma.category.create({
      data: { id: generateUuidV7(), name: "Media Guard", slug: "media-guard" },
    });
    const product = await ctx.prisma.product.create({
      data: {
        id: generateUuidV7(),
        title: "Active Media Coat",
        slug: "active-media-coat",
        status: "ACTIVE",
        baseMrpPaise: 1500000n,
        baseSellingPricePaise: 1200000n,
        hsnCode: "62019000",
        countryOfOrigin: "IN",
        genericName: "Coat",
        manufacturerDetails: "Aura Elite Atelier Pvt Ltd",
        netQuantity: "1 N",
        publishedAt: new Date(),
        categories: { create: { categoryId: cat.id, isPrimary: true } },
      },
    });
    const sizeAttr = await ctx.prisma.attribute.create({
      data: {
        id: generateUuidV7(),
        code: "size",
        name: "Size",
        displayType: "SIZE_BUTTON",
        isVariantAxis: true,
      },
    });
    const sizeVal = await ctx.prisma.attributeValue.create({
      data: { id: generateUuidV7(), attributeId: sizeAttr.id, code: "xl", label: "XL" },
    });
    await ctx.prisma.productVariant.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        sku: "AMC-XL",
        titleSuffix: "XL",
        combinationHash: "hash-amc-xl",
        mrpPaise: 1500000n,
        sellingPricePaise: 1200000n,
        weightGrams: 650,
        isActive: true,
      },
    });
    const readyImg = await ctx.prisma.mediaAsset.create({
      data: {
        id: generateUuidV7(),
        storageKey: `media/${product.id}/GALLERY_PRIMARY/111122223333.jpg`,
        cdnUrl: `http://localhost:9000/aura-elite-media/media/${product.id}/GALLERY_PRIMARY/111122223333.jpg`,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 2048n,
        validationStatus: "READY",
      },
    });
    const secondImg = await ctx.prisma.mediaAsset.create({
      data: {
        id: generateUuidV7(),
        storageKey: `media/${product.id}/GALLERY_SECONDARY/444455556666.jpg`,
        cdnUrl: `http://localhost:9000/aura-elite-media/media/${product.id}/GALLERY_SECONDARY/444455556666.jpg`,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 2048n,
        validationStatus: "READY",
      },
    });
    const primaryLink = await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        mediaAssetId: readyImg.id,
        role: "GALLERY_PRIMARY",
        isPrimary: true,
        sortOrder: 0,
      },
    });

    // Reject size value as colorAttributeValueId
    const badColorRes = await request(app)
      .post(`/api/v1/admin/media/products/${product.id}/attach`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        mediaAssetId: secondImg.id,
        role: "GALLERY_SECONDARY",
        colorAttributeValueId: sizeVal.id,
        isPrimary: false,
        sortOrder: 1,
      });
    expect(badColorRes.status).toBe(400);
    expect(badColorRes.body.error.code).toBe("VALIDATION_ERROR");

    // Block detaching last READY GALLERY_PRIMARY IMAGE of ACTIVE product
    const detachRes = await request(app)
      .delete(`/api/v1/admin/media/products/${product.id}/${primaryLink.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(detachRes.status).toBe(422);
    expect(detachRes.body.error.code).toBe("PUBLISH_INCOMPLETE");

    const stillExists = await ctx.prisma.productMedia.findUnique({ where: { id: primaryLink.id } });
    expect(stillExists).not.toBeNull();
  });
});
