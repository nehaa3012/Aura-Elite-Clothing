import {
  mediaAssetMetadataSchema,
  type PublicCategoryDetail,
  type PublicCategoryNode,
  type PublicCollectionDto,
  type PublicMediaItem,
  type PublicProductCard,
  type PublicProductDetail,
  type PublicProductVariant,
  type PublicProductsPage,
  type PublicProductsQuery,
  type SearchQuery,
  type SearchResponse,
  type SearchSuggestQuery,
  type SearchSuggestResponse,
  type SizeGuideDto,
  type StockStatus,
} from "@aura/contracts";
import { Prisma, type PrismaClient } from "@aura/db";
import {
  resolveColorScopedMedia,
  type ColorScopedMediaRow,
  type ResolvedMediaItem,
} from "@aura/domain";
import { toSafeInteger } from "@aura/utils";

const PUBLIC_MEDIA_SELECT = {
  id: true,
  mediaAssetId: true,
  role: true,
  colorAttributeValueId: true,
  variantId: true,
  isPrimary: true,
  sortOrder: true,
  mediaAsset: {
    select: {
      assetType: true,
      cdnUrl: true,
      mimeType: true,
      width: true,
      height: true,
      dominantColor: true,
      altText: true,
      posterAssetId: true,
      lodTier: true,
      metadataJson: true,
      validationStatus: true,
      posterAsset: {
        select: {
          cdnUrl: true,
          assetType: true,
          validationStatus: true,
        },
      },
    },
  },
} satisfies Prisma.ProductMediaSelect;

const PUBLIC_VARIANT_CARD_SELECT = {
  id: true,
  isActive: true,
  inventoryLevels: {
    where: { warehouse: { isActive: true } },
    select: {
      onHandSellable: true,
      reserved: true,
      lowStockThreshold: true,
    },
  },
  attributeValues: {
    select: {
      attribute: {
        select: {
          code: true,
          displayType: true,
        },
      },
      attributeValue: {
        select: {
          id: true,
          code: true,
          label: true,
          swatchHex: true,
          sortOrder: true,
        },
      },
    },
  },
} satisfies Prisma.ProductVariantSelect;

const PUBLIC_PRODUCT_CARD_SELECT = {
  id: true,
  title: true,
  slug: true,
  subtitle: true,
  baseMrpPaise: true,
  baseSellingPricePaise: true,
  currency: true,
  publishedAt: true,
  variants: {
    where: { isActive: true },
    select: PUBLIC_VARIANT_CARD_SELECT,
    orderBy: [{ sortOrder: "asc" }, { sku: "asc" }],
  },
  media: {
    where: {
      mediaAsset: {
        validationStatus: "READY",
        cdnUrl: { not: null },
      },
    },
    select: PUBLIC_MEDIA_SELECT,
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.ProductSelect;

const PUBLIC_VARIANT_DETAIL_SELECT = {
  id: true,
  sku: true,
  titleSuffix: true,
  mrpPaise: true,
  sellingPricePaise: true,
  currency: true,
  isActive: true,
  weightGrams: true,
  sortOrder: true,
  inventoryLevels: {
    where: { warehouse: { isActive: true } },
    select: {
      onHandSellable: true,
      reserved: true,
      lowStockThreshold: true,
    },
  },
  attributeValues: {
    select: {
      attribute: {
        select: {
          code: true,
          name: true,
          displayType: true,
        },
      },
      attributeValue: {
        select: {
          id: true,
          code: true,
          label: true,
          swatchHex: true,
          sortOrder: true,
        },
      },
    },
    orderBy: [{ attributeId: "asc" }],
  },
} satisfies Prisma.ProductVariantSelect;

const PUBLIC_PRODUCT_DETAIL_SELECT = {
  id: true,
  title: true,
  slug: true,
  subtitle: true,
  description: true,
  genderTarget: true,
  fitType: true,
  fabricComposition: true,
  gsm: true,
  washCare: true,
  modelMeasurements: true,
  genericName: true,
  hsnCode: true,
  countryOfOrigin: true,
  manufacturerDetails: true,
  netQuantity: true,
  baseMrpPaise: true,
  baseSellingPricePaise: true,
  currency: true,
  isReturnable: true,
  returnWindowDays: true,
  seoTitle: true,
  seoDescription: true,
  publishedAt: true,
  categories: {
    where: { category: { isActive: true } },
    select: {
      isPrimary: true,
      category: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
    orderBy: [{ isPrimary: "desc" }, { categoryId: "asc" }],
  },
  collections: {
    where: {
      collection: {
        isActive: true,
      },
    },
    select: {
      sortOrder: true,
      collection: {
        select: {
          id: true,
          name: true,
          slug: true,
          startsAt: true,
          endsAt: true,
        },
      },
    },
    orderBy: [{ sortOrder: "asc" }, { collectionId: "asc" }],
  },
  tags: {
    select: {
      tag: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
    orderBy: [{ tagId: "asc" }],
  },
  sizeGuide: {
    select: {
      id: true,
      name: true,
      unit: true,
      notes: true,
      garmentType: true,
      createdAt: true,
      updatedAt: true,
      measurements: {
        select: {
          id: true,
          sizeGuideId: true,
          sizeLabel: true,
          chestIn: true,
          shoulderIn: true,
          lengthIn: true,
          waistIn: true,
          hipIn: true,
          inseamIn: true,
          sortOrder: true,
        },
        orderBy: [{ sortOrder: "asc" }, { sizeLabel: "asc" }],
      },
    },
  },
  variants: {
    where: { isActive: true },
    select: PUBLIC_VARIANT_DETAIL_SELECT,
    orderBy: [{ sortOrder: "asc" }, { sku: "asc" }],
  },
  media: {
    where: {
      mediaAsset: {
        validationStatus: "READY",
        cdnUrl: { not: null },
      },
    },
    select: PUBLIC_MEDIA_SELECT,
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.ProductSelect;

type PublicMediaRow = Prisma.ProductMediaGetPayload<{ select: typeof PUBLIC_MEDIA_SELECT }>;
type PublicProductCardRow = Prisma.ProductGetPayload<{
  select: typeof PUBLIC_PRODUCT_CARD_SELECT;
}>;
type PublicProductDetailRow = Prisma.ProductGetPayload<{
  select: typeof PUBLIC_PRODUCT_DETAIL_SELECT;
}>;

function assertInr(currency: string): "INR" {
  if (currency !== "INR") {
    throw new Error(`Unsupported currency in public catalog row: ${currency}`);
  }
  return "INR";
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function computeDiscountPct(mrpPaise: number, sellingPricePaise: number): number {
  if (mrpPaise <= 0 || sellingPricePaise >= mrpPaise) {
    return 0;
  }
  const diff = BigInt(mrpPaise - sellingPricePaise);
  const mrp = BigInt(mrpPaise);
  return Number((diff * 100n + mrp / 2n) / mrp);
}

function computeVariantStockStatus(
  levels: ReadonlyArray<{ onHandSellable: number; reserved: number; lowStockThreshold: number }>,
): StockStatus {
  if (levels.length === 0) {
    return "OUT_OF_STOCK";
  }
  let totalAvailable = 0;
  let threshold = 0;
  for (const level of levels) {
    totalAvailable += Math.max(0, level.onHandSellable - level.reserved);
    if (level.lowStockThreshold > threshold) {
      threshold = level.lowStockThreshold;
    }
  }
  if (totalAvailable <= 0) {
    return "OUT_OF_STOCK";
  }
  if (totalAvailable <= threshold) {
    return "LOW_STOCK";
  }
  return "IN_STOCK";
}

function combineStockStatuses(statuses: readonly StockStatus[]): StockStatus {
  if (statuses.includes("IN_STOCK")) {
    return "IN_STOCK";
  }
  if (statuses.includes("LOW_STOCK")) {
    return "LOW_STOCK";
  }
  return "OUT_OF_STOCK";
}

function isColorAttribute(attr: { code: string; displayType: string }): boolean {
  return attr.displayType === "SWATCH" || attr.code === "color";
}

function isSizeAttribute(attr: { code: string; displayType: string }): boolean {
  return attr.displayType === "SIZE_BUTTON" || attr.code === "size";
}

function decimalToNumberOrNull(value: Prisma.Decimal | null): number | null {
  return value !== null ? Number(value.toString()) : null;
}

function isCollectionActiveNow(
  collection: { startsAt: Date | null; endsAt: Date | null },
  now: Date,
): boolean {
  if (collection.startsAt && collection.startsAt > now) {
    return false;
  }
  if (collection.endsAt && collection.endsAt < now) {
    return false;
  }
  return true;
}

function buildMediaResolverInputs(rows: readonly PublicMediaRow[]): {
  domainRows: ColorScopedMediaRow[];
  posterUrls: Map<string, string | null>;
} {
  const domainRows: ColorScopedMediaRow[] = [];
  const posterUrls = new Map<string, string | null>();

  for (const row of rows) {
    const asset = row.mediaAsset;
    if (!asset.cdnUrl) {
      continue;
    }

    const requiresPoster = asset.assetType === "GLB_MODEL" || asset.assetType === "VIDEO";
    const hasValidReadyPoster =
      asset.posterAsset !== null &&
      asset.posterAsset.assetType === "IMAGE" &&
      asset.posterAsset.validationStatus === "READY" &&
      typeof asset.posterAsset.cdnUrl === "string" &&
      asset.posterAsset.cdnUrl.length > 0;

    posterUrls.set(row.id, hasValidReadyPoster ? asset.posterAsset!.cdnUrl : null);

    const parsedMeta =
      asset.metadataJson &&
      typeof asset.metadataJson === "object" &&
      !Array.isArray(asset.metadataJson)
        ? (asset.metadataJson as Record<string, unknown>)
        : null;

    domainRows.push({
      id: row.id,
      mediaAssetId: row.mediaAssetId,
      role: row.role,
      colorAttributeValueId: row.colorAttributeValueId,
      variantId: row.variantId,
      isPrimary: row.isPrimary,
      sortOrder: row.sortOrder,
      assetType: asset.assetType,
      validationStatus: asset.validationStatus,
      cdnUrl: asset.cdnUrl,
      mimeType: asset.mimeType,
      width: asset.width,
      height: asset.height,
      dominantColor: asset.dominantColor,
      altText: asset.altText,
      posterAssetId: asset.posterAssetId,
      ...(requiresPoster ? { posterStatus: hasValidReadyPoster ? "READY" : "REJECTED" } : {}),
      lodTier: asset.lodTier,
      metadataJson: parsedMeta,
    });
  }

  return { domainRows, posterUrls };
}

function toPublicMediaItem(
  item: ResolvedMediaItem,
  posterUrls: ReadonlyMap<string, string | null>,
): PublicMediaItem | null {
  if (!item.cdnUrl || !item.mimeType) {
    return null;
  }

  const parsedMeta = item.metadataJson
    ? mediaAssetMetadataSchema.safeParse(item.metadataJson)
    : null;
  const meta = parsedMeta?.success ? parsedMeta.data : null;
  const posterUrl = posterUrls.get(item.id) ?? null;

  return {
    id: item.id,
    mediaAssetId: item.mediaAssetId,
    role: item.role,
    resolvedFrom: item.resolvedFrom,
    colorAttributeValueId: item.colorAttributeValueId,
    variantId: item.variantId,
    isPrimary: item.isPrimary,
    sortOrder: item.sortOrder,
    assetType: item.assetType,
    cdnUrl: item.cdnUrl,
    mimeType: item.mimeType,
    width: item.width ?? null,
    height: item.height ?? null,
    dominantColor: item.dominantColor ?? null,
    altText: item.altText ?? null,
    posterAssetId: item.posterAssetId ?? null,
    ...(posterUrl !== null ? { posterUrl } : {}),
    lodTier: item.lodTier ?? null,
    ...(meta?.hookCalibration ? { hookCalibration: meta.hookCalibration } : {}),
    ...(meta?.turntable360 ? { turntable360: meta.turntable360 } : {}),
  };
}

function toPublicProductCard(row: PublicProductCardRow): PublicProductCard {
  const baseMrpPaise = toSafeInteger(row.baseMrpPaise, "baseMrpPaise");
  const baseSellingPricePaise = toSafeInteger(row.baseSellingPricePaise, "baseSellingPricePaise");

  const { domainRows, posterUrls } = buildMediaResolverInputs(row.media);
  const resolved = resolveColorScopedMedia(domainRows);

  const colorMap = new Map<
    string,
    { valueId: string; code: string; label: string; swatchHex: string | null; sortOrder: number }
  >();
  const sizeMap = new Map<string, { label: string; sortOrder: number }>();
  const variantStatuses: StockStatus[] = [];

  for (const variant of row.variants) {
    variantStatuses.push(computeVariantStockStatus(variant.inventoryLevels));
    for (const av of variant.attributeValues) {
      if (isColorAttribute(av.attribute)) {
        if (!colorMap.has(av.attributeValue.id)) {
          colorMap.set(av.attributeValue.id, {
            valueId: av.attributeValue.id,
            code: av.attributeValue.code,
            label: av.attributeValue.label,
            swatchHex: av.attributeValue.swatchHex,
            sortOrder: av.attributeValue.sortOrder,
          });
        }
      } else if (isSizeAttribute(av.attribute)) {
        if (!sizeMap.has(av.attributeValue.id)) {
          sizeMap.set(av.attributeValue.id, {
            label: av.attributeValue.label,
            sortOrder: av.attributeValue.sortOrder,
          });
        }
      }
    }
  }

  const colorSwatches = [...colorMap.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
    .map(({ valueId, code, label, swatchHex }) => ({ valueId, code, label, swatchHex }));

  const availableSizes = [
    ...new Set(
      [...sizeMap.values()]
        .sort(
          (a, b) =>
            a.sortOrder - b.sortOrder || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
        )
        .map((s) => s.label),
    ),
  ];

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    subtitle: row.subtitle,
    baseMrpPaise,
    baseSellingPricePaise,
    currency: assertInr(row.currency),
    discountPct: computeDiscountPct(baseMrpPaise, baseSellingPricePaise),
    stockStatus: combineStockStatuses(variantStatuses),
    primaryImage: resolved.galleryPrimary
      ? toPublicMediaItem(resolved.galleryPrimary, posterUrls)
      : null,
    hoverImage: resolved.hoverAlt ? toPublicMediaItem(resolved.hoverAlt, posterUrls) : null,
    rackThumbnail: resolved.rackThumbnail
      ? toPublicMediaItem(resolved.rackThumbnail, posterUrls)
      : null,
    colorSwatches,
    availableSizes,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
  };
}

function resolveProductDetailMedia(
  mediaRows: readonly PublicMediaRow[],
  colorValueIds: readonly string[],
  variantScopes: ReadonlyArray<{ variantId: string; colorAttributeValueId: string | null }>,
): PublicMediaItem[] {
  const { domainRows, posterUrls } = buildMediaResolverInputs(mediaRows);
  const byProductMediaId = new Map<string, PublicMediaItem>();

  const collectBundle = (bundle: ReturnType<typeof resolveColorScopedMedia>): void => {
    for (const item of bundle.items) {
      if (!byProductMediaId.has(item.id)) {
        const dto = toPublicMediaItem(item, posterUrls);
        if (dto) {
          byProductMediaId.set(dto.id, dto);
        }
      }
    }
  };

  collectBundle(resolveColorScopedMedia(domainRows));

  for (const colorAttributeValueId of colorValueIds) {
    collectBundle(resolveColorScopedMedia(domainRows, { colorAttributeValueId }));
  }

  for (const scope of variantScopes) {
    collectBundle(
      resolveColorScopedMedia(domainRows, {
        variantId: scope.variantId,
        ...(scope.colorAttributeValueId
          ? { colorAttributeValueId: scope.colorAttributeValueId }
          : {}),
      }),
    );
  }

  return [...byProductMediaId.values()].sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) {
      return a.isPrimary ? -1 : 1;
    }
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function toPublicProductDetail(row: PublicProductDetailRow, now: Date): PublicProductDetail {
  const baseMrpPaise = toSafeInteger(row.baseMrpPaise, "baseMrpPaise");
  const baseSellingPricePaise = toSafeInteger(row.baseSellingPricePaise, "baseSellingPricePaise");

  const colorValueIds = new Set<string>();
  const variantScopes: Array<{ variantId: string; colorAttributeValueId: string | null }> = [];
  const variants: PublicProductVariant[] = row.variants.map((variant) => {
    const mrpPaise = toSafeInteger(variant.mrpPaise, "mrpPaise");
    const sellingPricePaise = toSafeInteger(variant.sellingPricePaise, "sellingPricePaise");
    const stockStatus = computeVariantStockStatus(variant.inventoryLevels);

    let variantColorValueId: string | null = null;
    for (const av of variant.attributeValues) {
      if (isColorAttribute(av.attribute)) {
        colorValueIds.add(av.attributeValue.id);
        if (variantColorValueId === null) {
          variantColorValueId = av.attributeValue.id;
        }
      }
    }
    variantScopes.push({ variantId: variant.id, colorAttributeValueId: variantColorValueId });

    return {
      id: variant.id,
      sku: variant.sku,
      titleSuffix: variant.titleSuffix,
      mrpPaise,
      sellingPricePaise,
      currency: assertInr(variant.currency),
      discountPct: computeDiscountPct(mrpPaise, sellingPricePaise),
      isActive: variant.isActive,
      stockStatus,
      inStock: stockStatus !== "OUT_OF_STOCK",
      weightGrams: variant.weightGrams,
      sortOrder: variant.sortOrder,
      attributeValues: variant.attributeValues.map((av) => ({
        attributeCode: av.attribute.code,
        attributeName: av.attribute.name,
        displayType: av.attribute.displayType,
        valueId: av.attributeValue.id,
        valueCode: av.attributeValue.code,
        label: av.attributeValue.label,
        swatchHex: av.attributeValue.swatchHex,
      })),
    };
  });

  const sizeGuide: SizeGuideDto | null = row.sizeGuide
    ? {
        id: row.sizeGuide.id,
        name: row.sizeGuide.name,
        unit: row.sizeGuide.unit,
        notes: row.sizeGuide.notes,
        garmentType: row.sizeGuide.garmentType,
        measurements: row.sizeGuide.measurements.map((m) => ({
          id: m.id,
          sizeGuideId: m.sizeGuideId,
          sizeLabel: m.sizeLabel,
          chestIn: decimalToNumberOrNull(m.chestIn),
          shoulderIn: decimalToNumberOrNull(m.shoulderIn),
          lengthIn: decimalToNumberOrNull(m.lengthIn),
          waistIn: decimalToNumberOrNull(m.waistIn),
          hipIn: decimalToNumberOrNull(m.hipIn),
          inseamIn: decimalToNumberOrNull(m.inseamIn),
          sortOrder: m.sortOrder,
        })),
        createdAt: row.sizeGuide.createdAt.toISOString(),
        updatedAt: row.sizeGuide.updatedAt.toISOString(),
      }
    : null;

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    subtitle: row.subtitle,
    description: row.description,
    genderTarget: row.genderTarget,
    fitType: row.fitType,
    fabricComposition: row.fabricComposition,
    gsm: row.gsm,
    washCare: row.washCare,
    modelMeasurements: row.modelMeasurements,
    genericName: row.genericName,
    hsnCode: row.hsnCode,
    countryOfOrigin: row.countryOfOrigin,
    manufacturerDetails: row.manufacturerDetails,
    netQuantity: row.netQuantity,
    baseMrpPaise,
    baseSellingPricePaise,
    currency: assertInr(row.currency),
    discountPct: computeDiscountPct(baseMrpPaise, baseSellingPricePaise),
    isReturnable: row.isReturnable,
    returnWindowDays: row.returnWindowDays,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    stockStatus: combineStockStatuses(variants.map((v) => v.stockStatus)),
    categories: row.categories.map((c) => ({
      id: c.category.id,
      name: c.category.name,
      slug: c.category.slug,
      isPrimary: c.isPrimary,
    })),
    collections: row.collections
      .filter((c) => isCollectionActiveNow(c.collection, now))
      .map((c) => ({
        id: c.collection.id,
        name: c.collection.name,
        slug: c.collection.slug,
      })),
    tags: row.tags.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug,
    })),
    sizeGuide,
    variants,
    media: resolveProductDetailMedia(row.media, [...colorValueIds], variantScopes),
    reviewsSummary: {
      averageRating: null,
      totalCount: 0,
    },
  };
}

function buildProductFilterConditions(
  filters: {
    category?: string;
    collection?: string;
    color?: string;
    size?: string;
    fit?: string;
    fabric?: string;
    minPrice?: number;
    maxPrice?: number;
    inStock?: boolean;
    discount?: boolean;
  },
  now: Date,
): Prisma.Sql[] {
  const conditions: Prisma.Sql[] = [Prisma.sql`p.status = 'ACTIVE'`];

  if (filters.category) {
    conditions.push(Prisma.sql`
      EXISTS (
        SELECT 1
        FROM product_categories pc
        JOIN categories c ON c.id = pc.category_id
        WHERE pc.product_id = p.id
          AND c.slug = ${filters.category}
          AND c.is_active = true
      )
    `);
  }

  if (filters.collection) {
    conditions.push(Prisma.sql`
      EXISTS (
        SELECT 1
        FROM collection_products cp
        JOIN collections col ON col.id = cp.collection_id
        WHERE cp.product_id = p.id
          AND col.slug = ${filters.collection}
          AND col.is_active = true
          AND (col.starts_at IS NULL OR col.starts_at <= ${now})
          AND (col.ends_at IS NULL OR col.ends_at >= ${now})
      )
    `);
  }

  if (filters.fit) {
    conditions.push(Prisma.sql`LOWER(p.fit_type) = LOWER(${filters.fit})`);
  }

  if (filters.fabric) {
    const pattern = `%${escapeLikePattern(filters.fabric)}%`;
    conditions.push(Prisma.sql`p.fabric_composition ILIKE ${pattern} ESCAPE '\\'`);
  }

  if (filters.minPrice !== undefined) {
    conditions.push(Prisma.sql`p.base_selling_price_paise >= ${BigInt(filters.minPrice)}`);
  }

  if (filters.maxPrice !== undefined) {
    conditions.push(Prisma.sql`p.base_selling_price_paise <= ${BigInt(filters.maxPrice)}`);
  }

  if (filters.discount === true) {
    conditions.push(Prisma.sql`p.base_selling_price_paise < p.base_mrp_paise`);
  } else if (filters.discount === false) {
    conditions.push(Prisma.sql`p.base_selling_price_paise >= p.base_mrp_paise`);
  }

  if (filters.color) {
    conditions.push(Prisma.sql`
      EXISTS (
        SELECT 1
        FROM product_variants pv
        JOIN variant_attribute_values vav ON vav.variant_id = pv.id
        JOIN attributes a ON a.id = vav.attribute_id
        JOIN attribute_values av ON av.id = vav.attribute_value_id
        WHERE pv.product_id = p.id
          AND pv.is_active = true
          AND (a.code = 'color' OR a.display_type = 'SWATCH')
          AND (LOWER(av.code) = LOWER(${filters.color}) OR LOWER(av.label) = LOWER(${filters.color}))
      )
    `);
  }

  if (filters.size) {
    conditions.push(Prisma.sql`
      EXISTS (
        SELECT 1
        FROM product_variants pv
        JOIN variant_attribute_values vav ON vav.variant_id = pv.id
        JOIN attributes a ON a.id = vav.attribute_id
        JOIN attribute_values av ON av.id = vav.attribute_value_id
        WHERE pv.product_id = p.id
          AND pv.is_active = true
          AND (a.code = 'size' OR a.display_type = 'SIZE_BUTTON')
          AND (LOWER(av.code) = LOWER(${filters.size}) OR LOWER(av.label) = LOWER(${filters.size}))
      )
    `);
  }

  if (filters.inStock === true) {
    conditions.push(Prisma.sql`
      EXISTS (
        SELECT 1
        FROM product_variants pv
        JOIN inventory_levels il ON il.variant_id = pv.id
        JOIN warehouses w ON w.id = il.warehouse_id
        WHERE pv.product_id = p.id
          AND pv.is_active = true
          AND w.is_active = true
          AND (il.on_hand_sellable - il.reserved) > 0
      )
    `);
  } else if (filters.inStock === false) {
    conditions.push(Prisma.sql`
      NOT EXISTS (
        SELECT 1
        FROM product_variants pv
        JOIN inventory_levels il ON il.variant_id = pv.id
        JOIN warehouses w ON w.id = il.warehouse_id
        WHERE pv.product_id = p.id
          AND pv.is_active = true
          AND w.is_active = true
          AND (il.on_hand_sellable - il.reserved) > 0
      )
    `);
  }

  return conditions;
}

function buildOrderBySql(sort: PublicProductsQuery["sort"], hasRank: boolean): Prisma.Sql {
  switch (sort) {
    case "price_asc":
      return Prisma.sql`p.base_selling_price_paise ASC, p.id DESC`;
    case "price_desc":
      return Prisma.sql`p.base_selling_price_paise DESC, p.id DESC`;
    case "popular":
    case "newest":
    default:
      return hasRank
        ? Prisma.sql`rank_score DESC, p.published_at DESC NULLS LAST, p.id DESC`
        : Prisma.sql`p.published_at DESC NULLS LAST, p.id DESC`;
  }
}

async function hydrateProductCardsByIds(
  prisma: PrismaClient,
  orderedIds: readonly string[],
): Promise<PublicProductCard[]> {
  if (orderedIds.length === 0) {
    return [];
  }
  const rows = await prisma.product.findMany({
    where: {
      id: { in: [...orderedIds] },
      status: "ACTIVE",
    },
    select: PUBLIC_PRODUCT_CARD_SELECT,
  });

  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered: PublicProductCard[] = [];
  for (const id of orderedIds) {
    const row = byId.get(id);
    if (row) {
      ordered.push(toPublicProductCard(row));
    }
  }
  return ordered;
}

export async function listPublicProductsPage(
  prisma: PrismaClient,
  query: PublicProductsQuery,
): Promise<PublicProductsPage> {
  const now = new Date();
  const conditions = buildProductFilterConditions(query, now);
  const whereSql = Prisma.join(conditions, " AND ");
  const orderBySql = buildOrderBySql(query.sort, false);
  const offset = (query.page - 1) * query.limit;

  const [countRows, idRows] = await Promise.all([
    prisma.$queryRaw<Array<{ total: bigint }>>`
      SELECT COUNT(*)::bigint AS total
      FROM products p
      WHERE ${whereSql}
    `,
    prisma.$queryRaw<Array<{ id: string }>>`
      SELECT p.id
      FROM products p
      WHERE ${whereSql}
      ORDER BY ${orderBySql}
      LIMIT ${query.limit}
      OFFSET ${offset}
    `,
  ]);

  const total = toSafeInteger(countRows[0]?.total ?? 0n, "total");
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
  const items = await hydrateProductCardsByIds(
    prisma,
    idRows.map((r) => r.id),
  );

  return {
    items,
    page: query.page,
    limit: query.limit,
    total,
    totalPages,
  };
}

export async function findPublicProductBySlug(
  prisma: PrismaClient,
  slug: string,
): Promise<PublicProductDetail | null> {
  const row = await prisma.product.findFirst({
    where: { slug, status: "ACTIVE" },
    select: PUBLIC_PRODUCT_DETAIL_SELECT,
  });
  if (!row) {
    return null;
  }
  return toPublicProductDetail(row, new Date());
}

export async function findRelatedPublicProducts(
  prisma: PrismaClient,
  slug: string,
): Promise<PublicProductCard[] | null> {
  const now = new Date();
  const source = await prisma.product.findFirst({
    where: { slug, status: "ACTIVE" },
    select: {
      id: true,
      categories: {
        where: { category: { isActive: true } },
        select: { categoryId: true },
      },
      collections: {
        where: {
          collection: {
            isActive: true,
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
            ],
          },
        },
        select: { collectionId: true },
      },
    },
  });

  if (!source) {
    return null;
  }

  const categoryIds = source.categories.map((c) => c.categoryId);
  const collectionIds = source.collections.map((c) => c.collectionId);
  if (categoryIds.length === 0 && collectionIds.length === 0) {
    return [];
  }

  const orClauses: Prisma.ProductWhereInput[] = [];
  if (categoryIds.length > 0) {
    orClauses.push({ categories: { some: { categoryId: { in: categoryIds } } } });
  }
  if (collectionIds.length > 0) {
    orClauses.push({ collections: { some: { collectionId: { in: collectionIds } } } });
  }

  const rows = await prisma.product.findMany({
    where: {
      status: "ACTIVE",
      id: { not: source.id },
      OR: orClauses,
    },
    select: PUBLIC_PRODUCT_CARD_SELECT,
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: 8,
  });

  return rows.map(toPublicProductCard);
}

export async function listPublicCategoryTree(prisma: PrismaClient): Promise<PublicCategoryNode[]> {
  const rows = await prisma.category.findMany({
    where: { isActive: true },
    select: {
      id: true,
      parentId: true,
      name: true,
      slug: true,
      description: true,
      imageUrl: true,
      sortOrder: true,
      seoTitle: true,
      seoDescription: true,
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  const nodes = new Map<string, PublicCategoryNode>();
  for (const row of rows) {
    nodes.set(row.id, {
      id: row.id,
      parentId: row.parentId,
      name: row.name,
      slug: row.slug,
      description: row.description,
      imageUrl: row.imageUrl,
      sortOrder: row.sortOrder,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      children: [],
    });
  }

  const roots: PublicCategoryNode[] = [];
  for (const node of nodes.values()) {
    if (node.parentId === null) {
      roots.push(node);
    } else {
      const parent = nodes.get(node.parentId);
      if (parent) {
        parent.children.push(node);
      }
      // Categories whose parent is inactive are intentionally omitted.
    }
  }

  return roots;
}

export async function findPublicCategoryBySlug(
  prisma: PrismaClient,
  slug: string,
): Promise<PublicCategoryDetail | null> {
  const row = await prisma.category.findFirst({
    where: { slug, isActive: true },
    select: {
      id: true,
      parentId: true,
      name: true,
      slug: true,
      description: true,
      imageUrl: true,
      sortOrder: true,
      seoTitle: true,
      seoDescription: true,
      children: {
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          slug: true,
          imageUrl: true,
        },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      },
    },
  });
  return row;
}

export async function listPublicCollections(prisma: PrismaClient): Promise<PublicCollectionDto[]> {
  const now = new Date();
  const rows = await prisma.collection.findMany({
    where: {
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      bannerUrl: true,
      startsAt: true,
      endsAt: true,
      seoTitle: true,
      seoDescription: true,
    },
    orderBy: [{ startsAt: "desc" }, { name: "asc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    bannerUrl: row.bannerUrl,
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    endsAt: row.endsAt ? row.endsAt.toISOString() : null,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
  }));
}

export async function findPublicCollectionBySlug(
  prisma: PrismaClient,
  slug: string,
): Promise<PublicCollectionDto | null> {
  const now = new Date();
  const row = await prisma.collection.findFirst({
    where: {
      slug,
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      bannerUrl: true,
      startsAt: true,
      endsAt: true,
      seoTitle: true,
      seoDescription: true,
    },
  });

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    bannerUrl: row.bannerUrl,
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    endsAt: row.endsAt ? row.endsAt.toISOString() : null,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
  };
}

export async function searchPublicProducts(
  prisma: PrismaClient,
  query: SearchQuery,
): Promise<SearchResponse> {
  const now = new Date();
  const q = query.q;
  const ilikePattern = `%${escapeLikePattern(q)}%`;
  const conditions = buildProductFilterConditions(query, now);

  conditions.push(Prisma.sql`(
    p.search_vector @@ websearch_to_tsquery('english', ${q})
    OR ${q} <% p.title
    OR p.title % ${q}
    OR p.title ILIKE ${ilikePattern} ESCAPE '\\'
  )`);

  const whereSql = Prisma.join(conditions, " AND ");
  const orderBySql = buildOrderBySql(query.sort, true);
  const offset = (query.page - 1) * query.limit;

  const [
    countRows,
    rankedRows,
    categoryFacets,
    collectionFacets,
    colorFacets,
    sizeFacets,
    priceRows,
  ] = await prisma.$transaction(async (tx) => {
    // Transaction-local thresholds let PostgreSQL use products_title_trgm_idx via <% / %
    // without mutating session-wide settings on pooled connections.
    await tx.$executeRaw`SELECT set_config('pg_trgm.word_similarity_threshold', '0.3', true), set_config('pg_trgm.similarity_threshold', '0.25', true)`;
    return Promise.all([
      tx.$queryRaw<Array<{ total: bigint }>>`
        SELECT COUNT(*)::bigint AS total
        FROM products p
        WHERE ${whereSql}
      `,
      tx.$queryRaw<Array<{ id: string; rank_score: number }>>`
        SELECT
          p.id,
          (
            CASE
              WHEN p.search_vector @@ websearch_to_tsquery('english', ${q})
                THEN ts_rank(p.search_vector, websearch_to_tsquery('english', ${q})) * 2.0
              ELSE 0.0
            END
            + word_similarity(${q}, p.title)
          )::float8 AS rank_score
        FROM products p
        WHERE ${whereSql}
        ORDER BY ${orderBySql}
        LIMIT ${query.limit}
        OFFSET ${offset}
      `,
      tx.$queryRaw<Array<{ code: string; label: string; count: bigint }>>`
        SELECT c.slug AS code, c.name AS label, COUNT(DISTINCT p.id)::bigint AS count
        FROM products p
        JOIN product_categories pc ON pc.product_id = p.id
        JOIN categories c ON c.id = pc.category_id AND c.is_active = true
        WHERE ${whereSql}
        GROUP BY c.slug, c.name
        ORDER BY count DESC, c.name ASC
      `,
      tx.$queryRaw<Array<{ code: string; label: string; count: bigint }>>`
        SELECT col.slug AS code, col.name AS label, COUNT(DISTINCT p.id)::bigint AS count
        FROM products p
        JOIN collection_products cp ON cp.product_id = p.id
        JOIN collections col ON col.id = cp.collection_id
          AND col.is_active = true
          AND (col.starts_at IS NULL OR col.starts_at <= ${now})
          AND (col.ends_at IS NULL OR col.ends_at >= ${now})
        WHERE ${whereSql}
        GROUP BY col.slug, col.name
        ORDER BY count DESC, col.name ASC
      `,
      tx.$queryRaw<
        Array<{ code: string; label: string; swatch_hex: string | null; count: bigint }>
      >`
        SELECT av.code, av.label, av.swatch_hex, COUNT(DISTINCT p.id)::bigint AS count
        FROM products p
        JOIN product_variants pv ON pv.product_id = p.id AND pv.is_active = true
        JOIN variant_attribute_values vav ON vav.variant_id = pv.id
        JOIN attributes a ON a.id = vav.attribute_id AND (a.code = 'color' OR a.display_type = 'SWATCH')
        JOIN attribute_values av ON av.id = vav.attribute_value_id
        WHERE ${whereSql}
        GROUP BY av.code, av.label, av.swatch_hex
        ORDER BY count DESC, av.label ASC
      `,
      tx.$queryRaw<Array<{ code: string; label: string; count: bigint }>>`
        SELECT av.code, av.label, COUNT(DISTINCT p.id)::bigint AS count
        FROM products p
        JOIN product_variants pv ON pv.product_id = p.id AND pv.is_active = true
        JOIN variant_attribute_values vav ON vav.variant_id = pv.id
        JOIN attributes a ON a.id = vav.attribute_id AND (a.code = 'size' OR a.display_type = 'SIZE_BUTTON')
        JOIN attribute_values av ON av.id = vav.attribute_value_id
        WHERE ${whereSql}
        GROUP BY av.code, av.label
        ORDER BY count DESC, av.label ASC
      `,
      tx.$queryRaw<Array<{ min_paise: bigint | null; max_paise: bigint | null }>>`
        SELECT
          MIN(p.base_selling_price_paise)::bigint AS min_paise,
          MAX(p.base_selling_price_paise)::bigint AS max_paise
        FROM products p
        WHERE ${whereSql}
      `,
    ]);
  });

  const total = toSafeInteger(countRows[0]?.total ?? 0n, "total");
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
  const items = await hydrateProductCardsByIds(
    prisma,
    rankedRows.map((r) => r.id),
  );

  const minPaise = priceRows[0]?.min_paise;
  const maxPaise = priceRows[0]?.max_paise;

  return {
    query: q,
    items,
    facets: {
      categories: categoryFacets.map((f) => ({
        code: f.code,
        label: f.label,
        count: toSafeInteger(f.count, "facetCount"),
      })),
      collections: collectionFacets.map((f) => ({
        code: f.code,
        label: f.label,
        count: toSafeInteger(f.count, "facetCount"),
      })),
      colors: colorFacets.map((f) => ({
        code: f.code,
        label: f.label,
        swatchHex: f.swatch_hex,
        count: toSafeInteger(f.count, "facetCount"),
      })),
      sizes: sizeFacets.map((f) => ({
        code: f.code,
        label: f.label,
        count: toSafeInteger(f.count, "facetCount"),
      })),
      priceRange: {
        minPaise:
          minPaise !== null && minPaise !== undefined ? toSafeInteger(minPaise, "minPaise") : null,
        maxPaise:
          maxPaise !== null && maxPaise !== undefined ? toSafeInteger(maxPaise, "maxPaise") : null,
      },
    },
    page: query.page,
    limit: query.limit,
    total,
    totalPages,
  };
}

export async function suggestPublicCatalog(
  prisma: PrismaClient,
  query: SearchSuggestQuery,
): Promise<SearchSuggestResponse> {
  const q = query.q;
  const ilikePattern = `%${escapeLikePattern(q)}%`;

  const [productRows, categoryRows] = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('pg_trgm.word_similarity_threshold', '0.3', true), set_config('pg_trgm.similarity_threshold', '0.25', true)`;
    return Promise.all([
      tx.$queryRaw<
        Array<{
          id: string;
          title: string;
          slug: string;
          base_selling_price_paise: bigint;
          currency: string;
          primary_image_url: string | null;
        }>
      >`
      SELECT
        p.id,
        p.title,
        p.slug,
        p.base_selling_price_paise,
        p.currency,
        (
          SELECT ma.cdn_url
          FROM product_media pm
          JOIN media_assets ma ON ma.id = pm.media_asset_id
          WHERE pm.product_id = p.id
            AND pm.role = 'GALLERY_PRIMARY'
            AND ma.asset_type = 'IMAGE'
            AND ma.validation_status = 'READY'
            AND ma.cdn_url IS NOT NULL
          ORDER BY pm.is_primary DESC, pm.sort_order ASC, pm.id ASC
          LIMIT 1
        ) AS primary_image_url
      FROM products p
      WHERE p.status = 'ACTIVE'
        AND (
          p.search_vector @@ websearch_to_tsquery('english', ${q})
          OR ${q} <% p.title
          OR p.title % ${q}
          OR p.title ILIKE ${ilikePattern} ESCAPE '\\'
        )
      ORDER BY
        (
          CASE
            WHEN p.search_vector @@ websearch_to_tsquery('english', ${q})
              THEN ts_rank(p.search_vector, websearch_to_tsquery('english', ${q})) * 2.0
            ELSE 0.0
          END
          + word_similarity(${q}, p.title)
        ) DESC,
        p.published_at DESC NULLS LAST,
        p.id DESC
      LIMIT ${query.limit}
    `,
      tx.$queryRaw<Array<{ id: string; name: string; slug: string }>>`
      SELECT c.id, c.name, c.slug
      FROM categories c
      WHERE c.is_active = true
        AND (
          ${q} <% c.name
          OR c.name % ${q}
          OR c.name ILIKE ${ilikePattern} ESCAPE '\\'
        )
      ORDER BY word_similarity(${q}, c.name) DESC, c.sort_order ASC, c.name ASC
      LIMIT ${query.limit}
    `,
    ]);
  });

  return {
    products: productRows.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      baseSellingPricePaise: toSafeInteger(p.base_selling_price_paise, "baseSellingPricePaise"),
      currency: assertInr(p.currency),
      primaryImageUrl: p.primary_image_url,
    })),
    categories: categoryRows,
  };
}
