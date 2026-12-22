import { describe, expect, it } from "vitest";
import {
  checkPublishCompleteness,
  computeCombinationHash,
  resolveColorScopedMedia,
  slugify,
  type ColorScopedMediaRow,
  type PublishCompletenessInput,
} from "./index.js";

describe("computeCombinationHash", () => {
  it("produces identical lowercase 64-char SHA-256 hex regardless of pair order", () => {
    const colorPair = {
      attributeId: "attr-color",
      attributeValueId: "val-obsidian-black",
    };
    const sizePair = {
      attributeId: "attr-size",
      attributeValueId: "val-m",
    };

    const hashA = computeCombinationHash([sizePair, colorPair]);
    const hashB = computeCombinationHash([colorPair, sizePair]);

    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
  });

  it("normalizes whitespace and case before hashing", () => {
    const raw = computeCombinationHash([
      { attributeId: "  ATTR-COLOR ", attributeValueId: " VAL-BLACK " },
      { attributeId: "ATTR-SIZE", attributeValueId: "VAL-M" },
    ]);
    const normalized = computeCombinationHash([
      { attributeId: "attr-size", attributeValueId: "val-m" },
      { attributeId: "attr-color", attributeValueId: "val-black" },
    ]);

    expect(raw).toBe(normalized);
  });

  it("produces distinct hashes for different attribute values", () => {
    const hashM = computeCombinationHash([
      { attributeId: "attr-color", attributeValueId: "val-black" },
      { attributeId: "attr-size", attributeValueId: "val-m" },
    ]);
    const hashL = computeCombinationHash([
      { attributeId: "attr-color", attributeValueId: "val-black" },
      { attributeId: "attr-size", attributeValueId: "val-l" },
    ]);

    expect(hashM).not.toBe(hashL);
  });

  it("rejects empty input, empty IDs, or duplicate attributeId", () => {
    expect(() => computeCombinationHash([])).toThrow(Error);
    expect(() =>
      computeCombinationHash([{ attributeId: "  ", attributeValueId: "val-1" }]),
    ).toThrow(Error);
    expect(() => computeCombinationHash([{ attributeId: "attr-1", attributeValueId: "" }])).toThrow(
      Error,
    );
    expect(() =>
      computeCombinationHash([
        { attributeId: "Color", attributeValueId: "val-1" },
        { attributeId: " color ", attributeValueId: "val-2" },
      ]),
    ).toThrow(/duplicate/i);
  });
});

describe("slugify", () => {
  it("normalizes to lowercase kebab-case ASCII and collapses separators", () => {
    expect(slugify("Obsidian Cashmere Blazer")).toBe("obsidian-cashmere-blazer");
    expect(slugify("  Silk   Kurta — Limited  Edition!! ")).toBe("silk-kurta-limited-edition");
    expect(slugify("---hello___world---")).toBe("hello-world");
  });

  it("strips diacritics and apostrophes cleanly", () => {
    expect(slugify("Crème Brûlée Café")).toBe("creme-brulee-cafe");
    expect(slugify("Men's Tailored Coat 2026")).toBe("mens-tailored-coat-2026");
  });

  it("returns empty string when input contains no ASCII alphanumeric characters", () => {
    expect(slugify("")).toBe("");
    expect(slugify("   --- !!!   ")).toBe("");
  });
});

describe("checkPublishCompleteness", () => {
  const validInput = (): PublishCompletenessInput => ({
    hsnCode: "6203",
    countryOfOrigin: "IN",
    genericName: "Men's Blazer",
    manufacturerDetails: "Aura Atelier Pvt Ltd, Mumbai 400001",
    netQuantity: "1 N",
    categoryCount: 1,
    variants: [
      {
        isActive: true,
        sku: "AUR-BLZ-BLK-M",
        mrpPaise: 1499900,
        sellingPricePaise: 1299900,
      },
    ],
    media: [
      {
        role: "GALLERY_PRIMARY",
        assetType: "IMAGE",
        validationStatus: "READY",
      },
    ],
  });

  it("passes with 2D READY GALLERY_PRIMARY image and zero 3D/360/video assets", () => {
    expect(checkPublishCompleteness(validInput())).toEqual({
      ok: true,
      missing: [],
    });
  });

  it("passes even when optional 3D/360/video assets are PENDING or REJECTED", () => {
    const input = validInput();
    const result = checkPublishCompleteness({
      ...input,
      media: [
        ...input.media,
        { role: "HERO_3D", assetType: "GLB_MODEL", validationStatus: "PENDING" },
        { role: "LOOKBOOK_VIDEO", assetType: "VIDEO", validationStatus: "REJECTED" },
      ],
    });

    expect(result).toEqual({ ok: true, missing: [] });
  });

  it("passes when categoryIds is supplied instead of categoryCount and inactive variant is incomplete", () => {
    const result = checkPublishCompleteness({
      hsnCode: "6203",
      countryOfOrigin: "IN",
      genericName: "Men's Blazer",
      manufacturerDetails: "Aura Atelier Pvt Ltd",
      netQuantity: "1 N",
      categoryIds: ["cat-outerwear"],
      variants: [
        {
          isActive: false,
          sku: "",
          mrpPaise: 1000,
          sellingPricePaise: 2000,
        },
        {
          isActive: true,
          sku: "AUR-BLZ-BLK-M",
          mrpPaise: 100000,
          sellingPricePaise: 100000,
        },
      ],
      media: [
        {
          role: "GALLERY_PRIMARY",
          assetType: "IMAGE",
          validationStatus: "READY",
        },
      ],
    });

    expect(result).toEqual({ ok: true, missing: [] });
  });

  it("rejects when GALLERY_PRIMARY READY IMAGE is missing or non-image", () => {
    const noImage = checkPublishCompleteness({
      ...validInput(),
      media: [
        { role: "GALLERY_PRIMARY", assetType: "IMAGE", validationStatus: "PENDING" },
        { role: "GALLERY_PRIMARY", assetType: "GLB_MODEL", validationStatus: "READY" },
        { role: "GALLERY_SECONDARY", assetType: "IMAGE", validationStatus: "READY" },
      ],
    });

    expect(noImage.ok).toBe(false);
    expect(noImage.missing).toContain("galleryPrimaryImage");
  });

  it("rejects missing categories, invalid active variants, and blank compliance fields", () => {
    const result = checkPublishCompleteness({
      hsnCode: "   ",
      countryOfOrigin: "",
      genericName: null,
      manufacturerDetails: undefined,
      netQuantity: "  ",
      categoryCount: 0,
      variants: [
        {
          isActive: true,
          sku: "  ",
          mrpPaise: 100000,
          sellingPricePaise: 120000,
        },
      ],
      media: [],
    });

    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(
      expect.arrayContaining([
        "galleryPrimaryImage",
        "activeVariant",
        "category",
        "hsnCode",
        "countryOfOrigin",
        "genericName",
        "manufacturerDetails",
        "netQuantity",
      ]),
    );
  });

  it("rejects negative sellingPricePaise or sellingPricePaise > mrpPaise on active variant", () => {
    const negative = checkPublishCompleteness({
      ...validInput(),
      variants: [
        {
          isActive: true,
          sku: "SKU-1",
          mrpPaise: 1000,
          sellingPricePaise: -1,
        },
      ],
    });
    expect(negative.ok).toBe(false);
    expect(negative.missing).toContain("activeVariant");

    const aboveMrp = checkPublishCompleteness({
      ...validInput(),
      variants: [
        {
          isActive: true,
          sku: "SKU-1",
          mrpPaise: 1000,
          sellingPricePaise: 1001,
        },
      ],
    });
    expect(aboveMrp.ok).toBe(false);
    expect(aboveMrp.missing).toContain("activeVariant");
  });
});

describe("resolveColorScopedMedia", () => {
  const makeRow = (
    overrides: Partial<ColorScopedMediaRow> &
      Pick<ColorScopedMediaRow, "id" | "mediaAssetId" | "role">,
  ): ColorScopedMediaRow => ({
    colorAttributeValueId: null,
    variantId: null,
    isPrimary: false,
    sortOrder: 0,
    assetType: "IMAGE",
    validationStatus: "READY",
    ...overrides,
  });

  it("applies variant -> color -> product default precedence per role and ignores other colors/variants", () => {
    const rows: ColorScopedMediaRow[] = [
      // Product defaults
      makeRow({
        id: "pm-def-1",
        mediaAssetId: "asset-def-primary",
        role: "GALLERY_PRIMARY",
        isPrimary: true,
      }),
      makeRow({ id: "pm-def-2", mediaAssetId: "asset-def-macro", role: "FABRIC_MACRO" }),
      // Color Black (shared by S, M, L)
      makeRow({
        id: "pm-blk-1",
        mediaAssetId: "asset-blk-primary",
        role: "GALLERY_PRIMARY",
        colorAttributeValueId: "color-black",
        isPrimary: true,
      }),
      makeRow({
        id: "pm-blk-sec-2",
        mediaAssetId: "asset-blk-sec-2",
        role: "GALLERY_SECONDARY",
        colorAttributeValueId: "color-black",
        sortOrder: 2,
      }),
      makeRow({
        id: "pm-blk-sec-1",
        mediaAssetId: "asset-blk-sec-1",
        role: "GALLERY_SECONDARY",
        colorAttributeValueId: "color-black",
        sortOrder: 1,
      }),
      // Unrelated color Ivory
      makeRow({
        id: "pm-ivr-1",
        mediaAssetId: "asset-ivr-primary",
        role: "GALLERY_PRIMARY",
        colorAttributeValueId: "color-ivory",
        isPrimary: true,
      }),
      // Variant override ONLY for GALLERY_PRIMARY on var-black-m
      makeRow({
        id: "pm-var-1",
        mediaAssetId: "asset-var-m-primary",
        role: "GALLERY_PRIMARY",
        variantId: "var-black-m",
        isPrimary: true,
      }),
      // Unrelated variant override on var-black-l
      makeRow({
        id: "pm-var-l",
        mediaAssetId: "asset-var-l-primary",
        role: "GALLERY_PRIMARY",
        variantId: "var-black-l",
        isPrimary: true,
      }),
    ];

    const resolvedM = resolveColorScopedMedia(rows, {
      colorAttributeValueId: "color-black",
      variantId: "var-black-m",
    });

    expect(resolvedM.galleryPrimary?.mediaAssetId).toBe("asset-var-m-primary");
    expect(resolvedM.galleryPrimary?.resolvedFrom).toBe("VARIANT");
    expect(resolvedM.gallerySecondary.map((i) => i.mediaAssetId)).toEqual([
      "asset-blk-sec-1",
      "asset-blk-sec-2",
    ]);
    expect(resolvedM.gallerySecondary[0]?.resolvedFrom).toBe("COLOR");
    expect(resolvedM.fabricMacro.map((i) => i.mediaAssetId)).toEqual(["asset-def-macro"]);
    expect(resolvedM.fabricMacro[0]?.resolvedFrom).toBe("PRODUCT_DEFAULT");

    // Size S shares color-black without a variant override -> gets color-black GALLERY_PRIMARY
    const resolvedS = resolveColorScopedMedia(rows, {
      colorAttributeValueId: "color-black",
      variantId: "var-black-s",
    });
    expect(resolvedS.galleryPrimary?.mediaAssetId).toBe("asset-blk-primary");
    expect(resolvedS.galleryPrimary?.resolvedFrom).toBe("COLOR");
  });

  it("excludes PENDING/PROCESSING/REJECTED assets so unready overrides do not shadow READY fallbacks", () => {
    const rows: ColorScopedMediaRow[] = [
      makeRow({
        id: "pm-def",
        mediaAssetId: "asset-def",
        role: "GALLERY_PRIMARY",
        validationStatus: "READY",
        isPrimary: true,
      }),
      makeRow({
        id: "pm-blk-pending",
        mediaAssetId: "asset-blk-pending",
        role: "GALLERY_PRIMARY",
        colorAttributeValueId: "color-black",
        validationStatus: "PENDING",
        isPrimary: true,
      }),
      makeRow({
        id: "pm-blk-rejected",
        mediaAssetId: "asset-blk-rejected",
        role: "HOVER_ALT",
        colorAttributeValueId: "color-black",
        validationStatus: "REJECTED",
      }),
    ];

    const resolved = resolveColorScopedMedia(rows, {
      colorAttributeValueId: "color-black",
    });

    expect(resolved.galleryPrimary?.mediaAssetId).toBe("asset-def");
    expect(resolved.galleryPrimary?.resolvedFrom).toBe("PRODUCT_DEFAULT");
    expect(resolved.hoverAlt).toBeNull();
  });

  it("deduplicates duplicate mediaAssetIds within the same role while allowing reuse across roles", () => {
    const rows: ColorScopedMediaRow[] = [
      makeRow({
        id: "pm-2",
        mediaAssetId: "asset-shared",
        role: "GALLERY_SECONDARY",
        colorAttributeValueId: "color-black",
        sortOrder: 2,
      }),
      makeRow({
        id: "pm-1",
        mediaAssetId: "asset-shared",
        role: "GALLERY_SECONDARY",
        colorAttributeValueId: "color-black",
        sortOrder: 1,
      }),
      makeRow({
        id: "pm-thumb",
        mediaAssetId: "asset-shared",
        role: "RACK_THUMBNAIL",
        colorAttributeValueId: "color-black",
      }),
    ];

    const resolved = resolveColorScopedMedia(rows, {
      colorAttributeValueId: "color-black",
    });

    expect(resolved.gallerySecondary).toHaveLength(1);
    expect(resolved.gallerySecondary[0]?.id).toBe("pm-1");
    expect(resolved.rackThumbnail?.mediaAssetId).toBe("asset-shared");
  });

  it("drops GLB_MODEL and VIDEO lacking a READY IMAGE posterAssetId (via posterStatus or candidate rows)", () => {
    const rows: ColorScopedMediaRow[] = [
      // Poster row present as READY IMAGE
      makeRow({
        id: "pm-poster-ready",
        mediaAssetId: "asset-poster-ready",
        role: "POSTER_FALLBACK",
        assetType: "IMAGE",
        validationStatus: "READY",
      }),
      // Poster row present as PENDING IMAGE
      makeRow({
        id: "pm-poster-pending",
        mediaAssetId: "asset-poster-pending",
        role: "POSTER_FALLBACK",
        assetType: "IMAGE",
        validationStatus: "PENDING",
      }),
      // GLB with no posterAssetId -> dropped
      makeRow({
        id: "pm-glb-no-poster",
        mediaAssetId: "asset-glb-no-poster",
        role: "HERO_3D",
        assetType: "GLB_MODEL",
        colorAttributeValueId: "color-black",
        posterAssetId: null,
      }),
      // GLB with PENDING poster in candidate rows -> dropped
      makeRow({
        id: "pm-glb-pending-poster",
        mediaAssetId: "asset-glb-pending-poster",
        role: "HERO_3D",
        assetType: "GLB_MODEL",
        colorAttributeValueId: "color-black",
        posterAssetId: "asset-poster-pending",
      }),
      // GLB default with READY poster resolved from candidate rows -> kept
      makeRow({
        id: "pm-glb-ok",
        mediaAssetId: "asset-glb-ok",
        role: "HERO_3D",
        assetType: "GLB_MODEL",
        posterAssetId: "asset-poster-ready",
      }),
      // VIDEO with standalone posterStatus READY -> kept
      makeRow({
        id: "pm-vid-ok",
        mediaAssetId: "asset-vid-ok",
        role: "LOOKBOOK_VIDEO",
        assetType: "VIDEO",
        colorAttributeValueId: "color-black",
        posterAssetId: "external-poster-id",
        posterStatus: "READY",
      }),
      // VIDEO with standalone posterStatus REJECTED -> dropped
      makeRow({
        id: "pm-vid-bad",
        mediaAssetId: "asset-vid-bad",
        role: "LOOKBOOK_VIDEO",
        assetType: "VIDEO",
        variantId: "var-black-m",
        posterAssetId: "external-poster-bad",
        posterStatus: "REJECTED",
      }),
    ];

    const resolved = resolveColorScopedMedia(rows, {
      colorAttributeValueId: "color-black",
      variantId: "var-black-m",
    });

    // Color-scoped GLBs lacked READY posters, so product-default GLB with READY poster wins
    expect(resolved.hero3d?.mediaAssetId).toBe("asset-glb-ok");
    expect(resolved.hero3d?.resolvedFrom).toBe("PRODUCT_DEFAULT");

    // Variant-scoped VIDEO had REJECTED posterStatus, so color-scoped VIDEO with READY posterStatus wins
    expect(resolved.lookbookVideo?.mediaAssetId).toBe("asset-vid-ok");
    expect(resolved.lookbookVideo?.resolvedFrom).toBe("COLOR");
  });

  it("rejects GLB_MODEL whose posterAssetId in candidate rows is not an IMAGE and resolves defaults when options are omitted", () => {
    const rows: ColorScopedMediaRow[] = [
      makeRow({
        id: "pm-def-img",
        mediaAssetId: "asset-def-img",
        role: "GALLERY_PRIMARY",
        isPrimary: true,
      }),
      makeRow({
        id: "pm-not-img",
        mediaAssetId: "asset-video-poster",
        role: "LOOKBOOK_VIDEO",
        assetType: "VIDEO",
        posterAssetId: "asset-def-img",
      }),
      makeRow({
        id: "pm-glb-bad-poster-type",
        mediaAssetId: "asset-glb-bad",
        role: "HERO_3D",
        assetType: "GLB_MODEL",
        posterAssetId: "asset-video-poster",
      }),
    ];

    const resolved = resolveColorScopedMedia(rows);
    expect(resolved.galleryPrimary?.mediaAssetId).toBe("asset-def-img");
    expect(resolved.lookbookVideo?.mediaAssetId).toBe("asset-video-poster");
    expect(resolved.hero3d).toBeNull();
  });
});
