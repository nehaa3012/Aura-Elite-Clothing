import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import {
  adminProductDetailSchema,
  adminProductsPageSchema,
  adminVariantDtoSchema,
  archiveProductResponseSchema,
  attributeDtoSchema,
  attributeValueDtoSchema,
  categoriesListResponseSchema,
  categoryDtoSchema,
  collectionDtoSchema,
  collectionsListResponseSchema,
  generateVariantsResponseSchema,
  publishProductResponseSchema,
  sizeGuideDtoSchema,
  sizeGuidesListResponseSchema,
  unpublishProductResponseSchema,
} from "@aura/contracts";
import { computeCombinationHash } from "@aura/domain";
import { createLogger } from "@aura/logger";
import { generateUuidV7 } from "@aura/utils";
import { createApp } from "../src/app.js";
import { createStaffAuth } from "../src/modules/auth/staff-auth.js";
import { ADMIN_ORIGIN, OUTBOX_KEY, createActiveAdmin } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const silentLogger = createLogger({
  service: "api-admin-catalog-test",
  env: "test",
  level: "silent",
});

describe("admin catalog CRUD, variant generator, and publish gate API", () => {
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

  async function seedDefaultWarehouse(): Promise<string> {
    const id = generateUuidV7();
    await ctx.prisma.warehouse.create({
      data: {
        id,
        code: "BLR-MAIN",
        name: "Bengaluru Main Warehouse",
        stateCode: "KA",
        postalCode: "560001",
        addressJson: { line1: "1 MG Road", city: "Bengaluru", state: "Karnataka" },
        isDefault: true,
        isActive: true,
      },
    });
    return id;
  }

  async function seedColorAndSize(cookie: string) {
    const colorAttrRes = await request(app)
      .post("/api/v1/admin/attributes")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookie)
      .send({ code: "color", name: "Color", displayType: "SWATCH", isVariantAxis: true });
    expect(colorAttrRes.status).toBe(201);
    const colorAttr = attributeDtoSchema.parse(colorAttrRes.body);

    const sizeAttrRes = await request(app)
      .post("/api/v1/admin/attributes")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookie)
      .send({ code: "size", name: "Size", displayType: "SIZE_BUTTON", isVariantAxis: true });
    expect(sizeAttrRes.status).toBe(201);
    const sizeAttr = attributeDtoSchema.parse(sizeAttrRes.body);

    const blackRes = await request(app)
      .post(`/api/v1/admin/attributes/${colorAttr.id}/values`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookie)
      .send({ code: "obsidian", label: "Obsidian Black", swatchHex: "#0B0B0D", sortOrder: 1 });
    const ivoryRes = await request(app)
      .post(`/api/v1/admin/attributes/${colorAttr.id}/values`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookie)
      .send({ code: "ivory", label: "Ivory Bone", swatchHex: "#F4F1EA", sortOrder: 2 });
    const mRes = await request(app)
      .post(`/api/v1/admin/attributes/${sizeAttr.id}/values`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookie)
      .send({ code: "m", label: "M", sortOrder: 1 });
    const lRes = await request(app)
      .post(`/api/v1/admin/attributes/${sizeAttr.id}/values`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", cookie)
      .send({ code: "l", label: "L", sortOrder: 2 });

    expect([blackRes.status, ivoryRes.status, mRes.status, lRes.status]).toEqual([
      201, 201, 201, 201,
    ]);

    return {
      colorAttr,
      sizeAttr,
      black: attributeValueDtoSchema.parse(blackRes.body),
      ivory: attributeValueDtoSchema.parse(ivoryRes.body),
      sizeM: attributeValueDtoSchema.parse(mRes.body),
      sizeL: attributeValueDtoSchema.parse(lRes.body),
    };
  }

  async function seedReadyPrimaryImage(productId: string) {
    const mediaAssetId = generateUuidV7();
    await ctx.prisma.mediaAsset.create({
      data: {
        id: mediaAssetId,
        storageKey: `products/${productId}/primary-${mediaAssetId}.webp`,
        cdnUrl: `http://localhost:9000/aura-elite-media/products/${productId}/primary-${mediaAssetId}.webp`,
        assetType: "IMAGE",
        mimeType: "image/webp",
        sizeBytes: BigInt(120_000),
        width: 1200,
        height: 1600,
        validationStatus: "READY",
      },
    });
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId,
        mediaAssetId,
        role: "GALLERY_PRIMARY",
        isPrimary: true,
        sortOrder: 0,
      },
    });
    return mediaAssetId;
  }

  it("enforces authentication and recent MFA step-up on publish, unpublish, and archive", async () => {
    const unauthCats = await request(app).get("/api/v1/admin/categories");
    expect(unauthCats.status).toBe(401);
    expect(unauthCats.body.error.code).toBe("UNAUTHENTICATED");

    const unauthProd = await request(app)
      .post("/api/v1/admin/products")
      .set("Origin", ADMIN_ORIGIN)
      .send({ title: "Nope", baseMrpPaise: 100000, baseSellingPricePaise: 90000 });
    expect(unauthProd.status).toBe(401);

    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "ops@auraelite.local" });

    const createRes = await request(app)
      .post("/api/v1/admin/products")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        title: "Obsidian Silk Shirt",
        baseMrpPaise: 499900,
        baseSellingPricePaise: 399900,
      });
    expect(createRes.status).toBe(201);
    const productId = createRes.body.id as string;

    // Expire MFA step-up window (20 minutes ago)
    await ctx.prisma.staffSession.updateMany({
      where: { userId: admin.id },
      data: { mfaVerifiedAt: new Date(Date.now() - 20 * 60 * 1000) },
    });

    for (const action of ["publish", "unpublish", "archive"] as const) {
      const res = await request(app)
        .post(`/api/v1/admin/products/${productId}/${action}`)
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("MFA_STEP_UP_REQUIRED");
      expect(res.headers["cache-control"]).toBe("no-store");
    }

    // Wrong Origin rejected
    const badOrigin = await request(app)
      .post("/api/v1/admin/categories")
      .set("Origin", "https://evil.example")
      .set("Cookie", admin.cookie)
      .send({ name: "Shirts" });
    expect(badOrigin.status).toBe(403);
  });

  it("supports categories, collections, attributes/values, and size guides CRUD with duplicate 409 and audit logs", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "cat@auraelite.local" });

    // Categories
    const rootCatRes = await request(app)
      .post("/api/v1/admin/categories")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ name: "Outerwear & Coats", defaultHsnCode: "6201" });
    expect(rootCatRes.status).toBe(201);
    const rootCat = categoryDtoSchema.parse(rootCatRes.body);
    expect(rootCat.slug).toBe("outerwear-coats");

    const dupCatRes = await request(app)
      .post("/api/v1/admin/categories")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ name: "Duplicate", slug: "outerwear-coats" });
    expect(dupCatRes.status).toBe(409);
    expect(dupCatRes.body.error.code).toBe("CONFLICT");

    const childCatRes = await request(app)
      .post("/api/v1/admin/categories")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ name: "Trench Coats", parentId: rootCat.id, sortOrder: 1 });
    expect(childCatRes.status).toBe(201);
    const childCat = categoryDtoSchema.parse(childCatRes.body);

    // Cycle rejected
    const cycleRes = await request(app)
      .patch(`/api/v1/admin/categories/${rootCat.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ parentId: childCat.id });
    expect(cycleRes.status).toBe(400);
    expect(cycleRes.body.error.code).toBe("VALIDATION_ERROR");

    const patchCatRes = await request(app)
      .patch(`/api/v1/admin/categories/${childCat.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ seoTitle: "Luxury Trench Coats" });
    expect(patchCatRes.status).toBe(200);
    expect(categoryDtoSchema.parse(patchCatRes.body).seoTitle).toBe("Luxury Trench Coats");

    const listCatsRes = await request(app)
      .get("/api/v1/admin/categories")
      .set("Cookie", admin.cookie);
    expect(listCatsRes.status).toBe(200);
    expect(categoriesListResponseSchema.parse(listCatsRes.body).items).toHaveLength(2);

    // Collections
    const colRes = await request(app)
      .post("/api/v1/admin/collections")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        name: "Autumn Atelier 2026",
        startsAt: "2026-09-01T00:00:00.000Z",
        endsAt: "2026-11-30T23:59:59.000Z",
      });
    expect(colRes.status).toBe(201);
    const col = collectionDtoSchema.parse(colRes.body);
    expect(col.slug).toBe("autumn-atelier-2026");

    const dupColRes = await request(app)
      .post("/api/v1/admin/collections")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ name: "Other", slug: "autumn-atelier-2026" });
    expect(dupColRes.status).toBe(409);

    const badWindowPatch = await request(app)
      .patch(`/api/v1/admin/collections/${col.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ endsAt: "2026-08-01T00:00:00.000Z" });
    expect(badWindowPatch.status).toBe(400);

    const patchColRes = await request(app)
      .patch(`/api/v1/admin/collections/${col.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ description: "Signature wool & silk capsule." });
    expect(patchColRes.status).toBe(200);
    expect(
      collectionsListResponseSchema.parse(
        (await request(app).get("/api/v1/admin/collections").set("Cookie", admin.cookie)).body,
      ).items,
    ).toHaveLength(1);

    // Attributes & values
    const attrRes = await request(app)
      .post("/api/v1/admin/attributes")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ code: "color", name: "Colour", displayType: "SWATCH" });
    expect(attrRes.status).toBe(201);
    const attr = attributeDtoSchema.parse(attrRes.body);

    const dupAttrRes = await request(app)
      .post("/api/v1/admin/attributes")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ code: "color", name: "Color Dup", displayType: "TEXT" });
    expect(dupAttrRes.status).toBe(409);

    const patchAttrRes = await request(app)
      .patch(`/api/v1/admin/attributes/${attr.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ name: "Color" });
    expect(patchAttrRes.status).toBe(200);
    expect(attributeDtoSchema.parse(patchAttrRes.body).name).toBe("Color");

    const valRes = await request(app)
      .post(`/api/v1/admin/attributes/${attr.id}/values`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ code: "noir", label: "Noir", swatchHex: "#111111" });
    expect(valRes.status).toBe(201);
    attributeValueDtoSchema.parse(valRes.body);

    const dupValRes = await request(app)
      .post(`/api/v1/admin/attributes/${attr.id}/values`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ code: "noir", label: "Noir 2", swatchHex: "#222222" });
    expect(dupValRes.status).toBe(409);

    const listAttrRes = await request(app)
      .get("/api/v1/admin/attributes")
      .set("Cookie", admin.cookie);
    expect(listAttrRes.status).toBe(200);
    expect(listAttrRes.body.items[0].values).toHaveLength(1);

    // Size Guides
    const sgRes = await request(app)
      .post("/api/v1/admin/size-guides")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        name: "Tailored Shirts — IN",
        unit: "INCH",
        garmentType: "SHIRT",
        measurements: [
          { sizeLabel: "M", chestIn: 40.5, shoulderIn: 18, lengthIn: 29, sortOrder: 1 },
          { sizeLabel: "L", chestIn: 42.5, shoulderIn: 18.75, lengthIn: 30, sortOrder: 2 },
        ],
      });
    expect(sgRes.status).toBe(201);
    const sg = sizeGuideDtoSchema.parse(sgRes.body);
    expect(sg.measurements[0]?.chestIn).toBe(40.5);

    const dupSgRes = await request(app)
      .post("/api/v1/admin/size-guides")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        name: "Tailored Shirts — IN",
        garmentType: "SHIRT",
        measurements: [{ sizeLabel: "S", chestIn: 38 }],
      });
    expect(dupSgRes.status).toBe(409);

    const patchSgRes = await request(app)
      .patch(`/api/v1/admin/size-guides/${sg.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        notes: "Relaxed drape.",
        measurements: [{ sizeLabel: "XL", chestIn: 44.5, sortOrder: 3 }],
      });
    expect(patchSgRes.status).toBe(200);
    const patchedSg = sizeGuideDtoSchema.parse(patchSgRes.body);
    expect(patchedSg.measurements).toHaveLength(1);
    expect(patchedSg.measurements[0]?.sizeLabel).toBe("XL");

    const listSgRes = await request(app)
      .get("/api/v1/admin/size-guides")
      .set("Cookie", admin.cookie);
    expect(listSgRes.status).toBe(200);
    expect(sizeGuidesListResponseSchema.parse(listSgRes.body).items).toHaveLength(1);

    // Verify audit logs written for mutations
    const auditActions = (await ctx.prisma.auditLog.findMany({ select: { action: true } })).map(
      (row) => row.action,
    );
    expect(auditActions).toEqual(
      expect.arrayContaining([
        "category.created",
        "category.updated",
        "collection.created",
        "collection.updated",
        "attribute.created",
        "attribute.updated",
        "attribute_value.created",
        "size_guide.created",
        "size_guide.updated",
      ]),
    );
  });

  it("generates color × size variant matrix with default warehouse inventory_levels and enforces hash/attribute guards", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "var@auraelite.local" });
    const warehouseId = await seedDefaultWarehouse();
    const { colorAttr, sizeAttr, black, ivory, sizeM, sizeL } = await seedColorAndSize(
      admin.cookie,
    );

    const prodRes = await request(app)
      .post("/api/v1/admin/products")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        title: "Structured Wool Blazer",
        baseMrpPaise: 1499900,
        baseSellingPricePaise: 1299900,
      });
    expect(prodRes.status).toBe(201);
    const product = adminProductDetailSchema.parse(prodRes.body);

    // Duplicate slug rejected
    const dupProdRes = await request(app)
      .post("/api/v1/admin/products")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        title: "Other Blazer",
        slug: product.slug,
        baseMrpPaise: 100000,
        baseSellingPricePaise: 90000,
      });
    expect(dupProdRes.status).toBe(409);

    // Guard 1: mismatched attributeValueId vs attributeId -> 400 VALIDATION_ERROR
    const mismatchRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/variants/generate`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        combinations: [
          {
            sku: "AURA-BLZ-BAD",
            titleSuffix: "Bad",
            mrpPaise: 1499900,
            sellingPricePaise: 1299900,
            weightGrams: 750,
            attributeValues: [
              { attributeId: colorAttr.id, attributeValueId: sizeM.id }, // belongs to sizeAttr!
            ],
          },
        ],
      });
    expect(mismatchRes.status).toBe(400);
    expect(mismatchRes.body.error.code).toBe("VALIDATION_ERROR");

    // Generate 2 x 2 matrix
    const genRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/variants/generate`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        combinations: [
          {
            sku: "AURA-BLZ-BLK-M",
            titleSuffix: "Obsidian Black / M",
            mrpPaise: 1499900,
            sellingPricePaise: 1299900,
            costPricePaise: 420000,
            weightGrams: 780,
            sortOrder: 0,
            attributeValues: [
              { attributeId: colorAttr.id, attributeValueId: black.id },
              { attributeId: sizeAttr.id, attributeValueId: sizeM.id },
            ],
          },
          {
            sku: "AURA-BLZ-BLK-L",
            titleSuffix: "Obsidian Black / L",
            mrpPaise: 1499900,
            sellingPricePaise: 1299900,
            costPricePaise: 420000,
            weightGrams: 800,
            sortOrder: 1,
            attributeValues: [
              { attributeId: colorAttr.id, attributeValueId: black.id },
              { attributeId: sizeAttr.id, attributeValueId: sizeL.id },
            ],
          },
          {
            sku: "AURA-BLZ-IVR-M",
            titleSuffix: "Ivory Bone / M",
            mrpPaise: 1499900,
            sellingPricePaise: 1299900,
            costPricePaise: 420000,
            weightGrams: 780,
            sortOrder: 2,
            attributeValues: [
              { attributeId: colorAttr.id, attributeValueId: ivory.id },
              { attributeId: sizeAttr.id, attributeValueId: sizeM.id },
            ],
          },
          {
            sku: "AURA-BLZ-IVR-L",
            titleSuffix: "Ivory Bone / L",
            mrpPaise: 1499900,
            sellingPricePaise: 1299900,
            costPricePaise: 420000,
            weightGrams: 800,
            sortOrder: 3,
            attributeValues: [
              { attributeId: colorAttr.id, attributeValueId: ivory.id },
              { attributeId: sizeAttr.id, attributeValueId: sizeL.id },
            ],
          },
        ],
      });
    expect(genRes.status).toBe(201);
    const generated = generateVariantsResponseSchema.parse(genRes.body);
    expect(generated.items).toHaveLength(4);

    // Confirm deterministic combinationHash and safe integer paise
    const firstVariant = generated.items[0]!;
    expect(firstVariant.combinationHash).toBe(
      computeCombinationHash([
        { attributeId: sizeAttr.id, attributeValueId: sizeM.id },
        { attributeId: colorAttr.id, attributeValueId: black.id },
      ]),
    );
    expect(firstVariant.mrpPaise).toBe(1499900);
    expect(firstVariant.costPricePaise).toBe(420000);

    // Guard 2: default-warehouse inventory_levels rows auto-created with 0
    const levels = await ctx.prisma.inventoryLevel.findMany({
      where: { warehouseId },
    });
    expect(levels).toHaveLength(4);
    for (const level of levels) {
      expect(level.onHandSellable).toBe(0);
      expect(level.reserved).toBe(0);
      expect(level.damaged).toBe(0);
    }

    // Re-sending reversed attribute order -> 409 CONFLICT
    const reversedHashRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/variants/generate`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        combinations: [
          {
            sku: "AURA-BLZ-BLK-M-DUP",
            titleSuffix: "Dup reversed",
            mrpPaise: 1499900,
            sellingPricePaise: 1299900,
            weightGrams: 780,
            attributeValues: [
              { attributeId: sizeAttr.id, attributeValueId: sizeM.id },
              { attributeId: colorAttr.id, attributeValueId: black.id },
            ],
          },
        ],
      });
    expect(reversedHashRes.status).toBe(409);
    expect(reversedHashRes.body.error.code).toBe("CONFLICT");
    expect(String(reversedHashRes.body.error.message)).toMatch(/combination/i);

    // Batch failure mid-way rolls back atomically (no partial variant or inventory_level row)
    const partialFailRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/variants/generate`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        combinations: [
          {
            sku: "AURA-BLZ-NEW-OK",
            titleSuffix: "Should Roll Back",
            mrpPaise: 1499900,
            sellingPricePaise: 1299900,
            weightGrams: 780,
            attributeValues: [{ attributeId: colorAttr.id, attributeValueId: black.id }],
          },
          {
            sku: "AURA-BLZ-BLK-M", // already exists -> triggers P2002
            titleSuffix: "Dup SKU",
            mrpPaise: 1499900,
            sellingPricePaise: 1299900,
            weightGrams: 780,
            attributeValues: [{ attributeId: sizeAttr.id, attributeValueId: sizeM.id }],
          },
        ],
      });
    expect(partialFailRes.status).toBe(409);
    expect(String(partialFailRes.body.error.message)).toMatch(/SKU/i);
    expect(await ctx.prisma.productVariant.count({ where: { sku: "AURA-BLZ-NEW-OK" } })).toBe(0);
    expect(await ctx.prisma.inventoryLevel.count({ where: { warehouseId } })).toBe(4);

    // Partial variant update + price invariant
    const badPriceRes = await request(app)
      .patch(`/api/v1/admin/variants/${firstVariant.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ sellingPricePaise: 1600000 });
    expect(badPriceRes.status).toBe(400);

    const patchVarRes = await request(app)
      .patch(`/api/v1/admin/variants/${firstVariant.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ sellingPricePaise: 1199900, costPricePaise: 400000 });
    expect(patchVarRes.status).toBe(200);
    const updatedVar = adminVariantDtoSchema.parse(patchVarRes.body);
    expect(updatedVar.sellingPricePaise).toBe(1199900);
    expect(updatedVar.costPricePaise).toBe(400000);

    // Confirm duplicate SKU conflict on PATCH
    const dupSkuRes = await request(app)
      .patch(`/api/v1/admin/variants/${firstVariant.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ sku: "AURA-BLZ-BLK-L" });
    expect(dupSkuRes.status).toBe(409);
  });

  it("fails fast with 409 CONFLICT when generating variants without a default warehouse", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "nowh@auraelite.local" });
    const { colorAttr, black } = await seedColorAndSize(admin.cookie);

    const prodRes = await request(app)
      .post("/api/v1/admin/products")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        title: "No Warehouse Shirt",
        baseMrpPaise: 299900,
        baseSellingPricePaise: 249900,
      });
    expect(prodRes.status).toBe(201);
    const product = adminProductDetailSchema.parse(prodRes.body);

    const genRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/variants/generate`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        combinations: [
          {
            sku: "AURA-NOWH-BLK",
            titleSuffix: "Obsidian Black",
            mrpPaise: 299900,
            sellingPricePaise: 249900,
            weightGrams: 300,
            attributeValues: [{ attributeId: colorAttr.id, attributeValueId: black.id }],
          },
        ],
      });
    expect(genRes.status).toBe(409);
    expect(genRes.body.error.code).toBe("CONFLICT");
    expect(String(genRes.body.error.message)).toMatch(/default warehouse/i);
    expect(await ctx.prisma.productVariant.count({ where: { productId: product.id } })).toBe(0);
  });

  it("enforces publish gate (422 PUBLISH_INCOMPLETE), allows 2D-only publish without 3D, and emits outbox_events + audit_logs", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "pub@auraelite.local" });
    await seedDefaultWarehouse();
    const { colorAttr, black } = await seedColorAndSize(admin.cookie);

    const catRes = await request(app)
      .post("/api/v1/admin/categories")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ name: "Shirts" });
    const cat = categoryDtoSchema.parse(catRes.body);

    const createRes = await request(app)
      .post("/api/v1/admin/products")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        title: "Atelier Linen Shirt",
        baseMrpPaise: 399900,
        baseSellingPricePaise: 349900,
      });
    expect(createRes.status).toBe(201);
    const product = adminProductDetailSchema.parse(createRes.body);

    // Missing everything required -> 422 PUBLISH_INCOMPLETE
    const failRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/publish`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(failRes.status).toBe(422);
    expect(failRes.body.error.code).toBe("PUBLISH_INCOMPLETE");
    expect(failRes.body.error.details.missing).toEqual(
      expect.arrayContaining([
        "galleryPrimaryImage",
        "activeVariant",
        "category",
        "hsnCode",
        "genericName",
        "manufacturerDetails",
        "netQuantity",
      ]),
    );

    const unpubFromDraft = await request(app)
      .post(`/api/v1/admin/products/${product.id}/unpublish`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(unpubFromDraft.status).toBe(409);
    expect(unpubFromDraft.body.error.code).toBe("INVALID_STATE_TRANSITION");

    // Fill compliance + category + variant, but leave image PENDING
    const patchRes = await request(app)
      .patch(`/api/v1/admin/products/${product.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        hsnCode: "6205",
        countryOfOrigin: "IN",
        genericName: "Men's Linen Shirt",
        manufacturerDetails: "Aura Elite Atelier Pvt Ltd, Bengaluru",
        netQuantity: "1 N",
        returnWindowDays: 14,
        categoryIds: [cat.id],
        primaryCategoryId: cat.id,
      });
    expect(patchRes.status).toBe(200);

    const genRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/variants/generate`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        combinations: [
          {
            sku: "AURA-LIN-BLK",
            titleSuffix: "Obsidian Black",
            mrpPaise: 399900,
            sellingPricePaise: 349900,
            weightGrams: 320,
            attributeValues: [{ attributeId: colorAttr.id, attributeValueId: black.id }],
          },
        ],
      });
    expect(genRes.status).toBe(201);

    const pendingAssetId = generateUuidV7();
    await ctx.prisma.mediaAsset.create({
      data: {
        id: pendingAssetId,
        storageKey: `products/${product.id}/pending.webp`,
        assetType: "IMAGE",
        mimeType: "image/webp",
        sizeBytes: BigInt(90_000),
        validationStatus: "PENDING",
      },
    });
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        mediaAssetId: pendingAssetId,
        role: "GALLERY_PRIMARY",
        isPrimary: true,
        sortOrder: 0,
      },
    });

    const pendingFailRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/publish`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(pendingFailRes.status).toBe(422);
    expect(pendingFailRes.body.error.code).toBe("PUBLISH_INCOMPLETE");
    expect(pendingFailRes.body.error.details.missing).toEqual(["galleryPrimaryImage"]);

    // Add READY 2D GALLERY_PRIMARY image (no 3D GLB!)
    await ctx.prisma.productMedia.deleteMany({ where: { productId: product.id } });
    await seedReadyPrimaryImage(product.id);

    const pubRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/publish`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(pubRes.status).toBe(200);
    const published = publishProductResponseSchema.parse(pubRes.body);
    expect(published.status).toBe("ACTIVE");

    // Verify product detail & list summary show ACTIVE + primaryImageUrl + variantCount
    const listRes = await request(app)
      .get(`/api/v1/admin/products?status=ACTIVE&categoryId=${cat.id}&q=linen`)
      .set("Cookie", admin.cookie);
    expect(listRes.status).toBe(200);
    const page = adminProductsPageSchema.parse(listRes.body);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.variantCount).toBe(1);
    expect(page.items[0]?.primaryImageUrl).toBeTruthy();

    const detailRes = await request(app)
      .get(`/api/v1/admin/products/${product.id}`)
      .set("Cookie", admin.cookie);
    expect(detailRes.status).toBe(200);
    const detail = adminProductDetailSchema.parse(detailRes.body);
    expect(detail.status).toBe("ACTIVE");
    expect(detail.media).toHaveLength(1);

    // Verify outbox_events row emitted on publish
    const pubOutbox = await ctx.prisma.outboxEvent.findFirst({
      where: { aggregateId: product.id, eventType: "catalog.product.published" },
    });
    expect(pubOutbox).not.toBeNull();
    expect(pubOutbox?.aggregateType).toBe("PRODUCT");
    expect(pubOutbox?.payloadJson).toEqual({
      productId: product.id,
      slug: product.slug,
      status: "ACTIVE",
    });

    // Unpublish emits catalog.product.unpublished
    const unpubRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/unpublish`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(unpubRes.status).toBe(200);
    expect(unpublishProductResponseSchema.parse(unpubRes.body).status).toBe("UNPUBLISHED");

    const unpubOutbox = await ctx.prisma.outboxEvent.findFirst({
      where: { aggregateId: product.id, eventType: "catalog.product.unpublished" },
    });
    expect(unpubOutbox).not.toBeNull();
    expect(unpubOutbox?.aggregateType).toBe("PRODUCT");
    expect(unpubOutbox?.payloadJson).toEqual({
      productId: product.id,
      slug: product.slug,
      status: "UNPUBLISHED",
    });

    // Archive from ACTIVE emits catalog.product.unpublished
    const repubRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/publish`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(repubRes.status).toBe(200);

    // Archive and confirm state transitions from ARCHIVED are blocked
    const archRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/archive`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(archRes.status).toBe(200);
    expect(archiveProductResponseSchema.parse(archRes.body).status).toBe("ARCHIVED");

    const unpubEvents = await ctx.prisma.outboxEvent.findMany({
      where: { aggregateId: product.id, eventType: "catalog.product.unpublished" },
    });
    expect(unpubEvents).toHaveLength(2);

    const repubArchived = await request(app)
      .post(`/api/v1/admin/products/${product.id}/publish`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(repubArchived.status).toBe(409);
    expect(repubArchived.body.error.code).toBe("INVALID_STATE_TRANSITION");

    // Audit rows written for create, update (full compliance/policy snapshot diff), publish, unpublish, and archive
    const productAudits = await ctx.prisma.auditLog.findMany({
      where: { entityType: "product", entityId: product.id },
      select: { action: true, beforeJson: true, afterJson: true },
    });
    const actions = productAudits.map((r) => r.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "product.created",
        "product.updated",
        "product.variants_generated",
        "product.published",
        "product.unpublished",
        "product.archived",
      ]),
    );

    const createdAudit = productAudits.find((r) => r.action === "product.created");
    expect(createdAudit?.afterJson).toMatchObject({
      title: "Atelier Linen Shirt",
      manufacturerDetails: null,
      returnWindowDays: null,
      isReturnable: true,
      countryOfOrigin: "IN",
      status: "DRAFT",
    });

    const updatedAudit = productAudits.find((r) => r.action === "product.updated");
    expect(updatedAudit?.beforeJson).toMatchObject({
      manufacturerDetails: null,
      returnWindowDays: null,
      genericName: null,
      netQuantity: null,
    });
    expect(updatedAudit?.afterJson).toMatchObject({
      manufacturerDetails: "Aura Elite Atelier Pvt Ltd, Bengaluru",
      returnWindowDays: 14,
      genericName: "Men's Linen Shirt",
      netQuantity: "1 N",
      hsnCode: "6205",
      categoryIds: [cat.id],
      primaryCategoryId: cat.id,
    });
  });

  it("prevents mutating an ACTIVE product into an incomplete state via updateProduct or updateVariant", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, {
      email: "active-guard@aura.local",
    });
    const cat = await ctx.prisma.category.create({
      data: { id: generateUuidV7(), name: "Guard Outerwear", slug: "guard-outerwear" },
    });
    await ctx.prisma.warehouse.create({
      data: {
        id: generateUuidV7(),
        code: "BLR-GUARD",
        name: "Bengaluru Guard",
        stateCode: "KA",
        postalCode: "560001",
        addressJson: { line1: "MG Road", city: "Bengaluru" },
        isDefault: true,
        isActive: true,
      },
    });
    const createRes = await request(app)
      .post("/api/v1/admin/products")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        title: "Guard Overcoat",
        baseMrpPaise: 1200000,
        baseSellingPricePaise: 1000000,
        hsnCode: "62019000",
        countryOfOrigin: "IN",
        genericName: "Overcoat",
        manufacturerDetails: "Aura Elite Atelier Pvt Ltd",
        netQuantity: "1 N",
        categoryIds: [cat.id],
      });
    expect(createRes.status).toBe(201);
    const product = createRes.body as { id: string };

    const attr = await ctx.prisma.attribute.create({
      data: {
        id: generateUuidV7(),
        code: "size",
        name: "Size",
        displayType: "SIZE_BUTTON",
        isVariantAxis: true,
      },
    });
    const val = await ctx.prisma.attributeValue.create({
      data: { id: generateUuidV7(), attributeId: attr.id, code: "m", label: "M" },
    });
    const genRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/variants/generate`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        combinations: [
          {
            sku: "GUARD-M",
            titleSuffix: "M",
            mrpPaise: 1200000,
            sellingPricePaise: 1000000,
            weightGrams: 650,
            attributeValues: [{ attributeId: attr.id, attributeValueId: val.id }],
          },
        ],
      });
    expect(genRes.status).toBe(201);
    const variantId = (genRes.body.items as Array<{ id: string }>)[0]!.id;

    const mediaAsset = await ctx.prisma.mediaAsset.create({
      data: {
        id: generateUuidV7(),
        storageKey: `media/${product.id}/GALLERY_PRIMARY/abc123def456.jpg`,
        cdnUrl: `http://localhost:9000/aura-elite-media/media/${product.id}/GALLERY_PRIMARY/abc123def456.jpg`,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 1000n,
        validationStatus: "READY",
      },
    });
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        mediaAssetId: mediaAsset.id,
        role: "GALLERY_PRIMARY",
        isPrimary: true,
        sortOrder: 0,
      },
    });

    const pubRes = await request(app)
      .post(`/api/v1/admin/products/${product.id}/publish`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(pubRes.status).toBe(200);

    // Clearing hsnCode on ACTIVE product must fail with 422 PUBLISH_INCOMPLETE
    const clearHsn = await request(app)
      .patch(`/api/v1/admin/products/${product.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ hsnCode: null });
    expect(clearHsn.status).toBe(422);
    expect(clearHsn.body.error.code).toBe("PUBLISH_INCOMPLETE");

    // Clearing categories on ACTIVE product must fail with 422 PUBLISH_INCOMPLETE
    const clearCats = await request(app)
      .patch(`/api/v1/admin/products/${product.id}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ categoryIds: [] });
    expect(clearCats.status).toBe(422);
    expect(clearCats.body.error.code).toBe("PUBLISH_INCOMPLETE");

    // Deactivating the sole active variant on ACTIVE product must fail with 422 PUBLISH_INCOMPLETE
    const deactivateLast = await request(app)
      .patch(`/api/v1/admin/variants/${variantId}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({ isActive: false });
    expect(deactivateLast.status).toBe(422);
    expect(deactivateLast.body.error.code).toBe("PUBLISH_INCOMPLETE");

    // Confirm rolled-back DB state remains intact
    const reloaded = await ctx.prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(reloaded.hsnCode).toBe("62019000");
    const reloadedVar = await ctx.prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
    });
    expect(reloadedVar.isActive).toBe(true);
  });
});
