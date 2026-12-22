import { describe, expect, it } from "vitest";
import {
  apiErrorCodeSchema,
  attachProductMediaBodySchema,
  createCategoryBodySchema,
  createCollectionBodySchema,
  createCsvImportBodySchema,
  createProductBodySchema,
  createSizeGuideBodySchema,
  createStockAdjustmentBodySchema,
  generateVariantsBodySchema,
  hookCalibrationSchema,
  presignMediaBodySchema,
  publicProductDetailSchema,
  publicProductsQuerySchema,
  turntable360ManifestSchema,
  updateMediaMetadataBodySchema,
  updateProductBodySchema,
  updateVariantBodySchema,
} from "./index.js";

const UUID_1 = "01950f3c-1111-7000-8000-000000000001";
const UUID_2 = "01950f3c-2222-7000-8000-000000000002";
const makeUuids = (count: number): string[] =>
  Array.from(
    { length: count },
    (_, index) => `01950f3c-3333-7000-8000-${String(index + 1).padStart(12, "0")}`,
  );

describe("apiErrorCodeSchema (Phase 3)", () => {
  it.each(["PUBLISH_INCOMPLETE", "MEDIA_INVALID", "MEDIA_NOT_READY", "POSTER_REQUIRED"] as const)(
    "accepts new error code %s",
    (code) => {
      expect(apiErrorCodeSchema.parse(code)).toBe(code);
    },
  );
});

describe("catalog strict schemas", () => {
  it("rejects costPricePaise and status tampering on createProductBodySchema", () => {
    const valid = createProductBodySchema.safeParse({
      title: "Double-Breasted Overcoat",
      baseMrpPaise: 1899900,
      baseSellingPricePaise: 1599900,
    });
    expect(valid.success).toBe(true);

    const withCost = createProductBodySchema.safeParse({
      title: "Double-Breasted Overcoat",
      baseMrpPaise: 1899900,
      baseSellingPricePaise: 1599900,
      costPricePaise: 500000,
    });
    expect(withCost.success).toBe(false);

    const withStatus = createProductBodySchema.safeParse({
      title: "Double-Breasted Overcoat",
      baseMrpPaise: 1899900,
      baseSellingPricePaise: 1599900,
      status: "ACTIVE",
    });
    expect(withStatus.success).toBe(false);
  });

  it("rejects baseSellingPricePaise > baseMrpPaise and unknown keys on updateProductBodySchema", () => {
    expect(
      createProductBodySchema.safeParse({
        title: "Overcoat",
        baseMrpPaise: 10000,
        baseSellingPricePaise: 10001,
      }).success,
    ).toBe(false);

    expect(
      updateProductBodySchema.safeParse({
        title: "Renamed Overcoat",
        costPricePaise: 100,
      }).success,
    ).toBe(false);

    expect(updateProductBodySchema.safeParse({}).success).toBe(false);
  });

  it("rejects costPricePaise and unknown keys on publicProductDetailSchema", () => {
    const baseDetail = {
      id: UUID_1,
      title: "Unlined Linen Blazer",
      slug: "unlined-linen-blazer",
      subtitle: null,
      description: "Summer tailoring",
      genderTarget: "UNISEX",
      fitType: "Relaxed",
      fabricComposition: "100% Linen",
      gsm: 220,
      washCare: "Dry clean only",
      modelMeasurements: null,
      genericName: "Blazer",
      hsnCode: "6203",
      countryOfOrigin: "IN",
      manufacturerDetails: "Aura Elite Clothing Pvt Ltd",
      netQuantity: "1 Unit",
      baseMrpPaise: 1299900,
      baseSellingPricePaise: 1099900,
      currency: "INR",
      discountPct: 15,
      isReturnable: true,
      returnWindowDays: 14,
      seoTitle: null,
      seoDescription: null,
      publishedAt: "2026-12-21T16:00:00.000Z",
      stockStatus: "IN_STOCK",
      categories: [{ id: UUID_2, name: "Tailoring", slug: "tailoring", isPrimary: true }],
      collections: [],
      tags: [],
      sizeGuide: null,
      variants: [
        {
          id: UUID_2,
          sku: "AEC-ULB-IVR-M",
          titleSuffix: "Raw Ivory / M",
          mrpPaise: 1299900,
          sellingPricePaise: 1099900,
          currency: "INR",
          discountPct: 15,
          isActive: true,
          stockStatus: "IN_STOCK",
          inStock: true,
          weightGrams: 650,
          sortOrder: 0,
          attributeValues: [],
        },
      ],
      media: [],
      reviewsSummary: { averageRating: null, totalCount: 0 },
    };

    expect(publicProductDetailSchema.safeParse(baseDetail).success).toBe(true);
    expect(
      publicProductDetailSchema.safeParse({
        ...baseDetail,
        variants: [{ ...baseDetail.variants[0], costPricePaise: 300000 }],
      }).success,
    ).toBe(false);
  });

  it("rejects tampered keys on category, collection, size guide, variant, and CSV schemas", () => {
    expect(
      createCategoryBodySchema.safeParse({ name: "Outerwear", slug: "outerwear", extra: true })
        .success,
    ).toBe(false);
    expect(
      createCollectionBodySchema.safeParse({
        name: "AW26",
        startsAt: "2026-12-22T00:00:00.000Z",
        endsAt: "2026-12-21T00:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(
      createSizeGuideBodySchema.safeParse({
        name: "Tailored Outerwear",
        garmentType: "OVERCOAT",
        measurements: [{ sizeLabel: "M", chestIn: 42 }],
      }).success,
    ).toBe(true);
    expect(
      generateVariantsBodySchema.safeParse({
        combinations: [
          {
            sku: "AEC-OTS-BLK-M",
            titleSuffix: "Obsidian / M",
            mrpPaise: 100000,
            sellingPricePaise: 90000,
            weightGrams: 1100,
            attributeValues: [{ attributeId: UUID_1, attributeValueId: UUID_2 }],
            combinationHash: "tampered",
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      updateVariantBodySchema.safeParse({ mrpPaise: 50000, sellingPricePaise: 60000 }).success,
    ).toBe(false);
    expect(
      createCsvImportBodySchema.safeParse({
        storageKey: "uploads/pending/import.csv",
        status: "COMPLETED",
      }).success,
    ).toBe(false);
  });

  it("validates createCsvImportBodySchema storageKey against path traversal and control chars", () => {
    expect(
      createCsvImportBodySchema.safeParse({ storageKey: "uploads/pending/import.csv" }).success,
    ).toBe(true);
    expect(createCsvImportBodySchema.safeParse({ storageKey: "catalog-2026.csv" }).success).toBe(
      true,
    );

    const invalidKeys = [
      "../secret",
      "uploads/pending/../x.csv",
      "uploads/./x.csv",
      "/leading/slash.csv",
      "uploads//double.csv",
      "uploads/pending/",
      "foo\\bar.csv",
      "foo\0bar.csv",
      "foo\nbar.csv",
      "foo\x7fbar.csv",
      "   ",
    ];

    for (const storageKey of invalidKeys) {
      expect(
        createCsvImportBodySchema.safeParse({ storageKey }).success,
        `Expected storageKey ${JSON.stringify(storageKey)} to be rejected`,
      ).toBe(false);
    }
  });

  it("parses publicProductsQuerySchema inStock='false' accurately as boolean false", () => {
    const parsed = publicProductsQuerySchema.parse({ inStock: "false", minPrice: "1000" });
    expect(parsed.inStock).toBe(false);
    expect(parsed.minPrice).toBe(1000);
    expect(parsed.sort).toBe("newest");
    expect(parsed.page).toBe(1);
    expect(parsed.limit).toBe(24);
    expect(
      publicProductsQuerySchema.safeParse({ minPrice: "5000", maxPrice: "1000" }).success,
    ).toBe(false);
  });
});

describe("media strict schemas & upload guards", () => {
  it("requires productId and role on presignMediaBodySchema and rejects validationStatus tampering", () => {
    const valid = presignMediaBodySchema.safeParse({
      productId: UUID_1,
      role: "GALLERY_PRIMARY",
      assetType: "IMAGE",
      mimeType: "image/webp",
      sizeBytes: 512_000,
    });
    expect(valid.success).toBe(true);

    expect(
      presignMediaBodySchema.safeParse({
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/webp",
        sizeBytes: 512_000,
      }).success,
    ).toBe(false);

    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        assetType: "IMAGE",
        mimeType: "image/webp",
        sizeBytes: 512_000,
      }).success,
    ).toBe(false);

    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/webp",
        sizeBytes: 512_000,
        validationStatus: "READY",
      }).success,
    ).toBe(false);
  });

  it("strictly bans image/svg+xml and text/html and enforces per-asset-type byte caps", () => {
    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/svg+xml",
        sizeBytes: 1024,
      }).success,
    ).toBe(false);

    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "TURNTABLE_360",
        assetType: "SEQUENCE_MANIFEST",
        mimeType: "text/html",
        sizeBytes: 1024,
      }).success,
    ).toBe(false);

    // IMAGE max 10 MB
    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 10 * 1024 * 1024,
      }).success,
    ).toBe(true);
    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 10 * 1024 * 1024 + 1,
      }).success,
    ).toBe(false);

    // VIDEO max 30 MB
    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "LOOKBOOK_VIDEO",
        assetType: "VIDEO",
        mimeType: "video/mp4",
        sizeBytes: 30 * 1024 * 1024,
      }).success,
    ).toBe(true);
    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "LOOKBOOK_VIDEO",
        assetType: "VIDEO",
        mimeType: "video/mp4",
        sizeBytes: 30 * 1024 * 1024 + 1,
      }).success,
    ).toBe(false);

    // GLB_MODEL max 10 MB
    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "HERO_3D",
        assetType: "GLB_MODEL",
        mimeType: "model/gltf-binary",
        sizeBytes: 10 * 1024 * 1024 + 1,
      }).success,
    ).toBe(false);

    // SEQUENCE_MANIFEST max 64 KB
    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "TURNTABLE_360",
        assetType: "SEQUENCE_MANIFEST",
        mimeType: "application/json",
        sizeBytes: 64 * 1024,
      }).success,
    ).toBe(true);
    expect(
      presignMediaBodySchema.safeParse({
        productId: UUID_1,
        role: "TURNTABLE_360",
        assetType: "SEQUENCE_MANIFEST",
        mimeType: "application/json",
        sizeBytes: 64 * 1024 + 1,
      }).success,
    ).toBe(false);
  });

  it("rejects validationStatus tampering on updateMediaMetadataBodySchema and attachProductMediaBodySchema", () => {
    expect(
      updateMediaMetadataBodySchema.safeParse({
        hookCalibration: {
          hookX: 0.5,
          apexY: 0.12,
          widthScale: 1.0,
          needsSvgHook: false,
        },
        validationStatus: "READY",
      }).success,
    ).toBe(false);

    expect(
      attachProductMediaBodySchema.safeParse({
        mediaAssetId: UUID_1,
        role: "GALLERY_PRIMARY",
        validationStatus: "READY",
      }).success,
    ).toBe(false);
  });

  it("validates hookCalibrationSchema bounds and optional SVG/stage fields", () => {
    expect(
      hookCalibrationSchema.safeParse({
        hookX: 0.5,
        apexY: 0.121,
        widthScale: 0.99,
        needsSvgHook: true,
        svgHookTopPct: 10.6,
        svgHookHeightPct: 12.2,
        detailOrigin: "50% 36%",
        stageWidthFactor: 0.99,
      }).success,
    ).toBe(true);

    expect(
      hookCalibrationSchema.safeParse({
        hookX: 1.2,
        apexY: 0.12,
        widthScale: 1,
        needsSvgHook: false,
      }).success,
    ).toBe(false);

    expect(
      hookCalibrationSchema.safeParse({
        hookX: 0.5,
        apexY: 0.12,
        widthScale: 0.3,
        needsSvgHook: false,
      }).success,
    ).toBe(false);

    expect(
      hookCalibrationSchema.safeParse({
        hookX: 0.5,
        apexY: 0.12,
        widthScale: 1.9,
        needsSvgHook: false,
      }).success,
    ).toBe(false);

    expect(
      hookCalibrationSchema.safeParse({
        hookX: 0.5,
        apexY: 0.12,
        widthScale: 1,
        needsSvgHook: false,
        unknown: true,
      }).success,
    ).toBe(false);
  });

  it("enforces 12–72 UUID frames and bounded fps on turntable360ManifestSchema", () => {
    expect(turntable360ManifestSchema.safeParse({ frameAssetIds: makeUuids(11) }).success).toBe(
      false,
    );
    expect(turntable360ManifestSchema.safeParse({ frameAssetIds: makeUuids(73) }).success).toBe(
      false,
    );
    expect(
      turntable360ManifestSchema.safeParse({ frameAssetIds: [...makeUuids(11), "not-a-uuid"] })
        .success,
    ).toBe(false);

    const valid12 = turntable360ManifestSchema.parse({ frameAssetIds: makeUuids(12) });
    expect(valid12.frameAssetIds).toHaveLength(12);
    expect(valid12.fps).toBeGreaterThanOrEqual(12);
    expect(valid12.fps).toBeLessThanOrEqual(24);

    expect(
      turntable360ManifestSchema.safeParse({ frameAssetIds: makeUuids(72), fps: 24 }).success,
    ).toBe(true);
    expect(
      turntable360ManifestSchema.safeParse({ frameAssetIds: makeUuids(24), fps: 11 }).success,
    ).toBe(false);
    expect(
      turntable360ManifestSchema.safeParse({ frameAssetIds: makeUuids(24), fps: 25 }).success,
    ).toBe(false);
  });
});

describe("inventory strict schemas", () => {
  it("accepts valid adjustment body and rejects client-supplied approvedByStaffId and zero delta", () => {
    expect(
      createStockAdjustmentBodySchema.safeParse({
        warehouseId: UUID_1,
        variantId: UUID_2,
        delta: -4,
        bucket: "SELLABLE",
        reasonCode: "CYCLE_COUNT",
        note: "Physical recount correction",
      }).success,
    ).toBe(true);

    expect(
      createStockAdjustmentBodySchema.safeParse({
        warehouseId: UUID_1,
        variantId: UUID_2,
        delta: 0,
        bucket: "SELLABLE",
        reasonCode: "CYCLE_COUNT",
      }).success,
    ).toBe(false);

    expect(
      createStockAdjustmentBodySchema.safeParse({
        warehouseId: UUID_1,
        variantId: UUID_2,
        delta: 5,
        bucket: "SELLABLE",
        reasonCode: "RESTOCK",
        approvedByStaffId: UUID_1,
      }).success,
    ).toBe(false);

    expect(
      createStockAdjustmentBodySchema.safeParse({
        warehouseId: UUID_1,
        variantId: UUID_2,
        delta: 5,
        bucket: "RESERVED",
        reasonCode: "RESTOCK",
      }).success,
    ).toBe(false);
  });
});
