import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import {
  publicCategoriesTreeResponseSchema,
  publicCategoryDetailSchema,
  publicCollectionDtoSchema,
  publicCollectionsListResponseSchema,
  publicProductDetailSchema,
  publicProductsPageSchema,
  publicRelatedProductsResponseSchema,
  searchResponseSchema,
  searchSuggestResponseSchema,
} from "@aura/contracts";
import { computeCombinationHash } from "@aura/domain";
import { createLogger } from "@aura/logger";
import { generateUuidV7 } from "@aura/utils";
import { createApp } from "../src/app.js";
import { OUTBOX_KEY } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const silentLogger = createLogger({
  service: "api-public-catalog-test",
  env: "test",
  level: "silent",
});

const FORBIDDEN_PUBLIC_KEYS = [
  "costPricePaise",
  "storageKey",
  "validationError",
  "validationStatus",
  "checksumSha256",
  "onHandSellable",
  "reserved",
  "damaged",
];

function assertNoForbiddenKeys(obj: unknown, path = "$"): void {
  if (obj === null || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoForbiddenKeys(item, `${path}[${idx}]`));
    return;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    expect(FORBIDDEN_PUBLIC_KEYS, `Forbidden key "${k}" leaked at ${path}`).not.toContain(k);
    assertNoForbiddenKeys(v, `${path}.${k}`);
  }
}

describe("canonical public catalog & search API", () => {
  let ctx: TestContext;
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
      ADMIN_URL: "http://localhost:3001",
      API_URL: "http://localhost:4000",
      TRUST_PROXY_HOPS: "1",
    });

    app = createApp({
      env,
      logger: silentLogger,
      catalogDeps: { prisma: ctx.prisma, redis: ctx.redis, logger: silentLogger },
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function seedRichCatalog() {
    const warehouseId = generateUuidV7();
    await ctx.prisma.warehouse.create({
      data: {
        id: warehouseId,
        code: "MUM-01",
        name: "Mumbai Flagship Warehouse",
        stateCode: "MH",
        postalCode: "400001",
        addressJson: { city: "Mumbai" },
        isDefault: true,
        isActive: true,
      },
    });

    const parentCatId = generateUuidV7();
    const blazersCatId = generateUuidV7();
    const inactiveCatId = generateUuidV7();
    await ctx.prisma.category.createMany({
      data: [
        {
          id: parentCatId,
          name: "Menswear",
          slug: "menswear",
          sortOrder: 0,
          isActive: true,
        },
        {
          id: blazersCatId,
          parentId: parentCatId,
          name: "Blazers",
          slug: "blazers",
          sortOrder: 1,
          isActive: true,
        },
        {
          id: inactiveCatId,
          name: "Archived Dept",
          slug: "archived-dept",
          sortOrder: 2,
          isActive: false,
        },
      ],
    });

    const activeCollectionId = generateUuidV7();
    const expiredCollectionId = generateUuidV7();
    await ctx.prisma.collection.createMany({
      data: [
        {
          id: activeCollectionId,
          name: "Monsoon Linen 2026",
          slug: "monsoon-linen-2026",
          isActive: true,
          startsAt: new Date(Date.now() - 86_400_000),
          endsAt: new Date(Date.now() + 86_400_000 * 30),
        },
        {
          id: expiredCollectionId,
          name: "Old Winter",
          slug: "old-winter",
          isActive: true,
          startsAt: new Date(Date.now() - 86_400_000 * 90),
          endsAt: new Date(Date.now() - 86_400_000 * 30),
        },
      ],
    });

    const colorAttrId = generateUuidV7();
    const sizeAttrId = generateUuidV7();
    const ivoryId = generateUuidV7();
    const noirId = generateUuidV7();
    const sizeMId = generateUuidV7();
    const sizeLId = generateUuidV7();

    await ctx.prisma.attribute.createMany({
      data: [
        { id: colorAttrId, code: "color", name: "Color", displayType: "SWATCH", sortOrder: 0 },
        { id: sizeAttrId, code: "size", name: "Size", displayType: "SIZE_BUTTON", sortOrder: 1 },
      ],
    });
    await ctx.prisma.attributeValue.createMany({
      data: [
        {
          id: ivoryId,
          attributeId: colorAttrId,
          code: "ivory",
          label: "Ivory",
          swatchHex: "#F5F2EB",
          sortOrder: 0,
        },
        {
          id: noirId,
          attributeId: colorAttrId,
          code: "noir",
          label: "Noir",
          swatchHex: "#111111",
          sortOrder: 1,
        },
        { id: sizeMId, attributeId: sizeAttrId, code: "m", label: "M", sortOrder: 0 },
        { id: sizeLId, attributeId: sizeAttrId, code: "l", label: "L", sortOrder: 1 },
      ],
    });

    // Active product: Unlined Linen Blazer
    const blazerId = generateUuidV7();
    const vIvoryM = generateUuidV7();
    const vIvoryL = generateUuidV7();
    const vNoirM = generateUuidV7();

    await ctx.prisma.product.create({
      data: {
        id: blazerId,
        title: "Unlined Linen Blazer",
        slug: "unlined-linen-blazer",
        subtitle: "Breathable Belgian linen tailoring",
        description: "Cut from airy woven linen for humid coastal evenings.",
        status: "ACTIVE",
        fitType: "Relaxed",
        fabricComposition: "100% Belgian Linen",
        genericName: "Blazer",
        hsnCode: "62033990",
        countryOfOrigin: "IN",
        manufacturerDetails: "Aura Elite Pvt Ltd",
        netQuantity: "1 N",
        baseMrpPaise: 1200000n,
        baseSellingPricePaise: 899900n,
        currency: "INR",
        publishedAt: new Date(),
        categories: { create: { categoryId: blazersCatId, isPrimary: true } },
        collections: { create: { collectionId: activeCollectionId, sortOrder: 0 } },
      },
    });

    await ctx.prisma.productVariant.createMany({
      data: [
        {
          id: vIvoryM,
          productId: blazerId,
          sku: "AEC-BLZ-IVR-M",
          combinationHash: computeCombinationHash([
            { attributeId: colorAttrId, attributeValueId: ivoryId },
            { attributeId: sizeAttrId, attributeValueId: sizeMId },
          ]),
          titleSuffix: "Ivory / M",
          mrpPaise: 1200000n,
          sellingPricePaise: 899900n,
          costPricePaise: 320000n,
          weightGrams: 550,
          isActive: true,
        },
        {
          id: vIvoryL,
          productId: blazerId,
          sku: "AEC-BLZ-IVR-L",
          combinationHash: computeCombinationHash([
            { attributeId: colorAttrId, attributeValueId: ivoryId },
            { attributeId: sizeAttrId, attributeValueId: sizeLId },
          ]),
          titleSuffix: "Ivory / L",
          mrpPaise: 1200000n,
          sellingPricePaise: 899900n,
          costPricePaise: 320000n,
          weightGrams: 570,
          isActive: true,
        },
        {
          id: vNoirM,
          productId: blazerId,
          sku: "AEC-BLZ-NOI-M",
          combinationHash: computeCombinationHash([
            { attributeId: colorAttrId, attributeValueId: noirId },
            { attributeId: sizeAttrId, attributeValueId: sizeMId },
          ]),
          titleSuffix: "Noir / M",
          mrpPaise: 1200000n,
          sellingPricePaise: 899900n,
          costPricePaise: 320000n,
          weightGrams: 550,
          isActive: true,
        },
      ],
    });

    await ctx.prisma.variantAttributeValue.createMany({
      data: [
        { variantId: vIvoryM, attributeId: colorAttrId, attributeValueId: ivoryId },
        { variantId: vIvoryM, attributeId: sizeAttrId, attributeValueId: sizeMId },
        { variantId: vIvoryL, attributeId: colorAttrId, attributeValueId: ivoryId },
        { variantId: vIvoryL, attributeId: sizeAttrId, attributeValueId: sizeLId },
        { variantId: vNoirM, attributeId: colorAttrId, attributeValueId: noirId },
        { variantId: vNoirM, attributeId: sizeAttrId, attributeValueId: sizeMId },
      ],
    });

    await ctx.prisma.inventoryLevel.createMany({
      data: [
        {
          id: generateUuidV7(),
          warehouseId,
          variantId: vIvoryM,
          onHandSellable: 12,
          reserved: 2,
          lowStockThreshold: 5,
        },
        {
          id: generateUuidV7(),
          warehouseId,
          variantId: vIvoryL,
          onHandSellable: 3,
          reserved: 0,
          lowStockThreshold: 5,
        },
        {
          id: generateUuidV7(),
          warehouseId,
          variantId: vNoirM,
          onHandSellable: 0,
          reserved: 0,
          lowStockThreshold: 5,
        },
      ],
    });

    // Media assets: READY primary, READY color-scoped ivory, PENDING, REJECTED, GLB without poster, GLB with READY poster
    const readyPrimaryId = generateUuidV7();
    const readyIvoryId = generateUuidV7();
    const pendingAssetId = generateUuidV7();
    const rejectedAssetId = generateUuidV7();
    const glbNoPosterId = generateUuidV7();
    const glbWithPosterId = generateUuidV7();
    const readyPosterId = generateUuidV7();

    await ctx.prisma.mediaAsset.createMany({
      data: [
        {
          id: readyPrimaryId,
          storageKey: "products/blazer/primary.webp",
          cdnUrl: "https://cdn.aura.test/products/blazer/primary.webp",
          checksumSha256: "a".repeat(64),
          assetType: "IMAGE",
          mimeType: "image/webp",
          sizeBytes: 12345n,
          width: 1200,
          height: 1600,
          validationStatus: "READY",
        },
        {
          id: readyIvoryId,
          storageKey: "products/blazer/ivory.webp",
          cdnUrl: "https://cdn.aura.test/products/blazer/ivory.webp",
          checksumSha256: "b".repeat(64),
          assetType: "IMAGE",
          mimeType: "image/webp",
          sizeBytes: 12345n,
          width: 1200,
          height: 1600,
          validationStatus: "READY",
        },
        {
          id: pendingAssetId,
          storageKey: "quarantine/blazer/pending.webp",
          cdnUrl: "https://cdn.aura.test/quarantine/pending.webp",
          assetType: "IMAGE",
          mimeType: "image/webp",
          sizeBytes: 12345n,
          validationStatus: "PENDING",
        },
        {
          id: rejectedAssetId,
          storageKey: "quarantine/blazer/rejected.webp",
          cdnUrl: "https://cdn.aura.test/quarantine/rejected.webp",
          assetType: "IMAGE",
          mimeType: "image/webp",
          sizeBytes: 12345n,
          validationStatus: "REJECTED",
          validationError: "MAGIC_BYTE_MISMATCH",
        },
        {
          id: glbNoPosterId,
          storageKey: "products/blazer/no-poster.glb",
          cdnUrl: "https://cdn.aura.test/products/blazer/no-poster.glb",
          assetType: "GLB_MODEL",
          mimeType: "model/gltf-binary",
          sizeBytes: 500000n,
          validationStatus: "READY",
        },
        {
          id: readyPosterId,
          storageKey: "products/blazer/poster.webp",
          cdnUrl: "https://cdn.aura.test/products/blazer/poster.webp",
          assetType: "IMAGE",
          mimeType: "image/webp",
          sizeBytes: 22222n,
          width: 1200,
          height: 1600,
          validationStatus: "READY",
        },
        {
          id: glbWithPosterId,
          storageKey: "products/blazer/hero.glb",
          cdnUrl: "https://cdn.aura.test/products/blazer/hero.glb",
          assetType: "GLB_MODEL",
          mimeType: "model/gltf-binary",
          sizeBytes: 600000n,
          posterAssetId: readyPosterId,
          validationStatus: "READY",
        },
      ],
    });

    await ctx.prisma.productMedia.createMany({
      data: [
        {
          id: generateUuidV7(),
          productId: blazerId,
          mediaAssetId: readyPrimaryId,
          role: "GALLERY_PRIMARY",
          isPrimary: true,
          sortOrder: 0,
        },
        {
          id: generateUuidV7(),
          productId: blazerId,
          colorAttributeValueId: ivoryId,
          mediaAssetId: readyIvoryId,
          role: "GALLERY_PRIMARY",
          isPrimary: true,
          sortOrder: 0,
        },
        {
          id: generateUuidV7(),
          productId: blazerId,
          mediaAssetId: pendingAssetId,
          role: "GALLERY_SECONDARY",
          sortOrder: 1,
        },
        {
          id: generateUuidV7(),
          productId: blazerId,
          mediaAssetId: rejectedAssetId,
          role: "GALLERY_SECONDARY",
          sortOrder: 2,
        },
        {
          id: generateUuidV7(),
          productId: blazerId,
          mediaAssetId: glbNoPosterId,
          role: "HERO_3D",
          sortOrder: 0,
        },
        {
          id: generateUuidV7(),
          productId: blazerId,
          colorAttributeValueId: ivoryId,
          mediaAssetId: glbWithPosterId,
          role: "HERO_3D",
          sortOrder: 0,
        },
        {
          id: generateUuidV7(),
          productId: blazerId,
          mediaAssetId: readyPosterId,
          role: "POSTER_FALLBACK",
          sortOrder: 0,
        },
      ],
    });

    // Related active product in same category
    const relatedId = generateUuidV7();
    await ctx.prisma.product.create({
      data: {
        id: relatedId,
        title: "Structured Wool Jacket",
        slug: "structured-wool-jacket",
        description: "Merino wool tailoring.",
        status: "ACTIVE",
        baseMrpPaise: 1500000n,
        baseSellingPricePaise: 1500000n,
        currency: "INR",
        publishedAt: new Date(Date.now() - 10_000),
        categories: { create: { categoryId: blazersCatId, isPrimary: true } },
      },
    });

    // Draft, Unpublished, Archived products (MUST NOT be exposed publicly)
    await ctx.prisma.product.createMany({
      data: [
        {
          id: generateUuidV7(),
          title: "Secret Draft Blazer",
          slug: "secret-draft-blazer",
          status: "DRAFT",
          baseMrpPaise: 900000n,
          baseSellingPricePaise: 900000n,
          currency: "INR",
        },
        {
          id: generateUuidV7(),
          title: "Unpublished Linen Coat",
          slug: "unpublished-linen-coat",
          status: "UNPUBLISHED",
          baseMrpPaise: 900000n,
          baseSellingPricePaise: 900000n,
          currency: "INR",
        },
        {
          id: generateUuidV7(),
          title: "Archived Classic Blazer",
          slug: "archived-classic-blazer",
          status: "ARCHIVED",
          baseMrpPaise: 900000n,
          baseSellingPricePaise: 900000n,
          currency: "INR",
        },
      ],
    });

    return {
      blazerId,
      relatedId,
      readyPrimaryId,
      readyIvoryId,
      pendingAssetId,
      rejectedAssetId,
      glbNoPosterId,
      glbWithPosterId,
      readyPosterId,
    };
  }

  it("hides DRAFT/UNPUBLISHED/ARCHIVED products and never leaks costPricePaise or storage metadata", async () => {
    const seeded = await seedRichCatalog();

    // Draft / unpublished / archived -> 404
    for (const slug of [
      "secret-draft-blazer",
      "unpublished-linen-coat",
      "archived-classic-blazer",
    ]) {
      const r = await request(app)
        .get(`/api/v1/products/${slug}`)
        .set("X-Forwarded-For", "10.0.0.1");
      expect(r.status).toBe(404);
    }

    // List active products
    const listRes = await request(app).get("/api/v1/products").set("X-Forwarded-For", "10.0.0.1");
    expect(listRes.status).toBe(200);
    expect(listRes.headers["cache-control"]).toBe(
      "public, s-maxage=60, stale-while-revalidate=300",
    );
    expect(listRes.headers["etag"]).toBeTruthy();
    assertNoForbiddenKeys(listRes.body);
    const page = publicProductsPageSchema.parse(listRes.body);
    expect(page.total).toBe(2);
    expect(page.items.map((i) => i.slug)).toEqual([
      "unlined-linen-blazer",
      "structured-wool-jacket",
    ]);

    // Filter discount=true & inStock=true & color=ivory & size=m
    const filteredRes = await request(app)
      .get(
        "/api/v1/products?discount=true&inStock=true&color=ivory&size=m&category=blazers&collection=monsoon-linen-2026",
      )
      .set("X-Forwarded-For", "10.0.0.1");
    expect(filteredRes.status).toBe(200);
    const filtered = publicProductsPageSchema.parse(filteredRes.body);
    expect(filtered.items.map((i) => i.slug)).toEqual(["unlined-linen-blazer"]);

    // Product detail checks
    const pdpRes = await request(app)
      .get("/api/v1/products/unlined-linen-blazer")
      .set("X-Forwarded-For", "10.0.0.1");
    expect(pdpRes.status).toBe(200);
    assertNoForbiddenKeys(pdpRes.body);
    const pdp = publicProductDetailSchema.parse(pdpRes.body);
    expect(pdp.stockStatus).toBe("IN_STOCK");
    expect(pdp.variants).toHaveLength(3);

    const mediaAssetIds = pdp.media.map((m) => m.mediaAssetId);
    expect(mediaAssetIds).not.toContain(seeded.pendingAssetId);
    expect(mediaAssetIds).not.toContain(seeded.rejectedAssetId);
    expect(mediaAssetIds).not.toContain(seeded.glbNoPosterId);
    expect(mediaAssetIds).toContain(seeded.readyPrimaryId);
    expect(mediaAssetIds).toContain(seeded.readyIvoryId);
    expect(mediaAssetIds).toContain(seeded.glbWithPosterId);
    expect(pdp.media.find((m) => m.mediaAssetId === seeded.glbWithPosterId)?.posterUrl).toBe(
      "https://cdn.aura.test/products/blazer/poster.webp",
    );

    // No duplicate media items
    expect(new Set(pdp.media.map((m) => m.id)).size).toBe(pdp.media.length);

    // Check variant stock status without raw counts
    expect(pdp.variants.find((v) => v.sku === "AEC-BLZ-IVR-M")?.stockStatus).toBe("IN_STOCK");
    expect(pdp.variants.find((v) => v.sku === "AEC-BLZ-IVR-L")?.stockStatus).toBe("LOW_STOCK");
    expect(pdp.variants.find((v) => v.sku === "AEC-BLZ-NOI-M")?.stockStatus).toBe("OUT_OF_STOCK");

    // Related products
    const relRes = await request(app)
      .get("/api/v1/products/unlined-linen-blazer/related")
      .set("X-Forwarded-For", "10.0.0.1");
    expect(relRes.status).toBe(200);
    assertNoForbiddenKeys(relRes.body);
    const rel = publicRelatedProductsResponseSchema.parse(relRes.body);
    expect(rel.items.map((i) => i.slug)).toEqual(["structured-wool-jacket"]);
  });

  it("serves active category trees, active collections, and rejects inactive/expired ones", async () => {
    await seedRichCatalog();

    const catRes = await request(app).get("/api/v1/categories").set("X-Forwarded-For", "10.0.0.2");
    expect(catRes.status).toBe(200);
    const tree = publicCategoriesTreeResponseSchema.parse(catRes.body);
    expect(tree.items).toHaveLength(1);
    expect(tree.items[0]?.slug).toBe("menswear");
    expect(tree.items[0]?.children.map((c) => c.slug)).toEqual(["blazers"]);

    const catDetailRes = await request(app)
      .get("/api/v1/categories/menswear")
      .set("X-Forwarded-For", "10.0.0.2");
    expect(catDetailRes.status).toBe(200);
    publicCategoryDetailSchema.parse(catDetailRes.body);

    const inactiveCatRes = await request(app)
      .get("/api/v1/categories/archived-dept")
      .set("X-Forwarded-For", "10.0.0.2");
    expect(inactiveCatRes.status).toBe(404);

    const colRes = await request(app).get("/api/v1/collections").set("X-Forwarded-For", "10.0.0.2");
    expect(colRes.status).toBe(200);
    const cols = publicCollectionsListResponseSchema.parse(colRes.body);
    expect(cols.items.map((c) => c.slug)).toEqual(["monsoon-linen-2026"]);

    const colDetailRes = await request(app)
      .get("/api/v1/collections/monsoon-linen-2026")
      .set("X-Forwarded-For", "10.0.0.2");
    expect(colDetailRes.status).toBe(200);
    publicCollectionDtoSchema.parse(colDetailRes.body);

    const expiredColRes = await request(app)
      .get("/api/v1/collections/old-winter")
      .set("X-Forwarded-For", "10.0.0.2");
    expect(expiredColRes.status).toBe(404);
  });

  it("supports typo-tolerant pg_trgm search and typeahead suggest without exposing drafts", async () => {
    await seedRichCatalog();

    const searchRes = await request(app)
      .get("/api/v1/search?q=blzer")
      .set("X-Forwarded-For", "10.0.0.3");
    expect(searchRes.status).toBe(200);
    assertNoForbiddenKeys(searchRes.body);
    const search = searchResponseSchema.parse(searchRes.body);
    expect(search.items.map((i) => i.title)).toContain("Unlined Linen Blazer");
    expect(search.items.map((i) => i.title)).not.toContain("Secret Draft Blazer");
    expect(search.items.map((i) => i.title)).not.toContain("Archived Classic Blazer");
    expect(search.facets.colors.map((c) => c.code)).toContain("ivory");
    expect(search.facets.priceRange.minPaise).toBe(899900);

    const suggestRes = await request(app)
      .get("/api/v1/search/suggest?q=blzer")
      .set("X-Forwarded-For", "10.0.0.3");
    expect(suggestRes.status).toBe(200);
    assertNoForbiddenKeys(suggestRes.body);
    const suggest = searchSuggestResponseSchema.parse(suggestRes.body);
    expect(suggest.products.map((p) => p.title)).toContain("Unlined Linen Blazer");
    expect(suggest.categories.map((c) => c.slug)).toContain("blazers");
  });

  it("returns 304 Not Modified when If-None-Match matches ETag", async () => {
    await seedRichCatalog();

    const first = await request(app).get("/api/v1/products").set("X-Forwarded-For", "10.0.0.4");
    expect(first.status).toBe(200);
    expect(first.headers["cache-control"]).toBe("public, s-maxage=60, stale-while-revalidate=300");
    const etag = first.headers["etag"];
    expect(etag).toBeTruthy();

    const second = await request(app)
      .get("/api/v1/products")
      .set("X-Forwarded-For", "10.0.0.4")
      .set("If-None-Match", etag!);
    expect(second.status).toBe(304);
    expect(second.text).toBe("");
    expect(second.headers["etag"]).toBe(etag);
  });

  it("enforces RL_PUBLIC_READ (120 req/min/IP) and returns 429 RATE_LIMITED with Retry-After", async () => {
    const ip = "198.51.100.77";
    const batchSize = 20;
    for (let i = 0; i < 120; i += batchSize) {
      const results = await Promise.all(
        Array.from({ length: batchSize }, () =>
          request(app).get("/api/v1/categories").set("X-Forwarded-For", ip),
        ),
      );
      for (const r of results) {
        expect(r.status).toBe(200);
      }
    }

    const blocked = await request(app).get("/api/v1/categories").set("X-Forwarded-For", ip);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("includes variant-scoped READY media in GET /api/v1/products/:slug", async () => {
    const seeded = await seedRichCatalog();
    const blazer = await ctx.prisma.product.findUniqueOrThrow({
      where: { slug: "unlined-linen-blazer" },
      include: { variants: true },
    });
    const targetVariant = blazer.variants[0]!;
    const variantImg = await ctx.prisma.mediaAsset.create({
      data: {
        id: generateUuidV7(),
        storageKey: `media/${blazer.id}/GALLERY_SECONDARY/varonly12345.jpg`,
        cdnUrl: `http://localhost:9000/aura-elite-media/media/${blazer.id}/GALLERY_SECONDARY/varonly12345.jpg`,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 3000n,
        validationStatus: "READY",
      },
    });
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: blazer.id,
        variantId: targetVariant.id,
        mediaAssetId: variantImg.id,
        role: "GALLERY_SECONDARY",
        isPrimary: false,
        sortOrder: 5,
      },
    });

    expect(seeded).toBeTruthy();
    const detailRes = await request(app)
      .get("/api/v1/products/unlined-linen-blazer")
      .set("X-Forwarded-For", "10.0.0.99");
    expect(detailRes.status).toBe(200);
    assertNoForbiddenKeys(detailRes.body);
    const detail = publicProductDetailSchema.parse(detailRes.body);
    expect(
      detail.media.some(
        (m) => m.variantId === targetVariant.id && m.mediaAssetId === variantImg.id,
      ),
    ).toBe(true);
  });
});
