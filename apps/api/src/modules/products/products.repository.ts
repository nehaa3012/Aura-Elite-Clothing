import {
  mediaAssetMetadataSchema,
  type AdminProductDetail,
  type AdminProductsPage,
  type AdminProductsQuery,
  type AdminVariantDto,
  type MediaAssetDto,
  type ProductMediaItem,
} from "@aura/contracts";
import type {
  MediaAssetType,
  MediaLodTier,
  MediaValidationStatus,
  Prisma,
  PrismaClient,
  ProductMediaRole,
  ProductStatus,
} from "@aura/db";
import { toSafeInteger } from "@aura/utils";

const VARIANT_SELECT = {
  id: true,
  productId: true,
  sku: true,
  barcode: true,
  combinationHash: true,
  titleSuffix: true,
  mrpPaise: true,
  sellingPricePaise: true,
  costPricePaise: true,
  currency: true,
  weightGrams: true,
  lengthCm: true,
  widthCm: true,
  heightCm: true,
  isActive: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  attributeValues: {
    select: {
      attributeId: true,
      attributeValueId: true,
      attribute: {
        select: {
          code: true,
          name: true,
        },
      },
      attributeValue: {
        select: {
          code: true,
          label: true,
          swatchHex: true,
        },
      },
    },
    orderBy: [{ attributeId: "asc" }],
  },
} satisfies Prisma.ProductVariantSelect;

const PRODUCT_DETAIL_SELECT = {
  id: true,
  title: true,
  slug: true,
  subtitle: true,
  description: true,
  status: true,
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
  sizeGuideId: true,
  seoTitle: true,
  seoDescription: true,
  publishedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  categories: {
    select: {
      categoryId: true,
      isPrimary: true,
    },
    orderBy: [{ isPrimary: "desc" }, { categoryId: "asc" }],
  },
  collections: {
    select: {
      collectionId: true,
      sortOrder: true,
    },
    orderBy: [{ sortOrder: "asc" }, { collectionId: "asc" }],
  },
  tags: {
    select: {
      tagId: true,
    },
    orderBy: [{ tagId: "asc" }],
  },
  variants: {
    select: VARIANT_SELECT,
    orderBy: [{ sortOrder: "asc" }, { sku: "asc" }],
  },
  media: {
    select: {
      id: true,
      productId: true,
      colorAttributeValueId: true,
      variantId: true,
      mediaAssetId: true,
      role: true,
      isPrimary: true,
      sortOrder: true,
      createdAt: true,
      mediaAsset: {
        select: {
          id: true,
          storageKey: true,
          cdnUrl: true,
          checksumSha256: true,
          assetVersion: true,
          assetType: true,
          mimeType: true,
          sizeBytes: true,
          width: true,
          height: true,
          dominantColor: true,
          altText: true,
          posterAssetId: true,
          lodTier: true,
          compressionCodec: true,
          triangleCount: true,
          textureMaxDim: true,
          metadataJson: true,
          validationStatus: true,
          validationError: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.ProductSelect;

export type VariantRow = {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  combinationHash: string;
  titleSuffix: string;
  mrpPaise: bigint;
  sellingPricePaise: bigint;
  costPricePaise: bigint | null;
  currency: string;
  weightGrams: number;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  attributeValues: Array<{
    attributeId: string;
    attributeValueId: string;
    attribute: { code: string; name: string };
    attributeValue: { code: string; label: string; swatchHex: string | null };
  }>;
};

type MediaAssetRow = {
  id: string;
  storageKey: string;
  cdnUrl: string | null;
  checksumSha256: string | null;
  assetVersion: number;
  assetType: MediaAssetType;
  mimeType: string;
  sizeBytes: bigint;
  width: number | null;
  height: number | null;
  dominantColor: string | null;
  altText: string | null;
  posterAssetId: string | null;
  lodTier: MediaLodTier | null;
  compressionCodec: string | null;
  triangleCount: number | null;
  textureMaxDim: number | null;
  metadataJson: Prisma.JsonValue | null;
  validationStatus: MediaValidationStatus;
  validationError: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ProductDetailRow = {
  id: string;
  title: string;
  slug: string;
  subtitle: string | null;
  description: string;
  status: ProductStatus;
  genderTarget: string | null;
  fitType: string | null;
  fabricComposition: string | null;
  gsm: number | null;
  washCare: string | null;
  modelMeasurements: string | null;
  genericName: string | null;
  hsnCode: string | null;
  countryOfOrigin: string;
  manufacturerDetails: string | null;
  netQuantity: string | null;
  baseMrpPaise: bigint;
  baseSellingPricePaise: bigint;
  currency: string;
  isReturnable: boolean;
  returnWindowDays: number | null;
  sizeGuideId: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  categories: Array<{ categoryId: string; isPrimary: boolean }>;
  collections: Array<{ collectionId: string; sortOrder: number }>;
  tags: Array<{ tagId: string }>;
  variants: VariantRow[];
  media: Array<{
    id: string;
    productId: string;
    colorAttributeValueId: string | null;
    variantId: string | null;
    mediaAssetId: string;
    role: ProductMediaRole;
    isPrimary: boolean;
    sortOrder: number;
    createdAt: Date;
    mediaAsset: MediaAssetRow;
  }>;
};

function assertInrCurrency(currency: string): "INR" {
  if (currency !== "INR") {
    throw new Error(`Unsupported currency in catalog row: ${currency}`);
  }
  return "INR";
}

function toMediaAssetDto(asset: MediaAssetRow): MediaAssetDto {
  return {
    id: asset.id,
    storageKey: asset.storageKey,
    cdnUrl: asset.cdnUrl,
    checksumSha256: asset.checksumSha256,
    assetVersion: asset.assetVersion,
    assetType: asset.assetType,
    mimeType: asset.mimeType,
    sizeBytes: toSafeInteger(asset.sizeBytes, "sizeBytes"),
    width: asset.width,
    height: asset.height,
    dominantColor: asset.dominantColor,
    altText: asset.altText,
    posterAssetId: asset.posterAssetId,
    lodTier: asset.lodTier,
    compressionCodec: asset.compressionCodec,
    triangleCount: asset.triangleCount,
    textureMaxDim: asset.textureMaxDim,
    metadataJson:
      asset.metadataJson !== null ? mediaAssetMetadataSchema.parse(asset.metadataJson) : null,
    validationStatus: asset.validationStatus,
    validationError: asset.validationError,
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
  };
}

export function toAdminVariantDto(row: VariantRow): AdminVariantDto {
  return {
    id: row.id,
    productId: row.productId,
    sku: row.sku,
    barcode: row.barcode,
    combinationHash: row.combinationHash,
    titleSuffix: row.titleSuffix,
    mrpPaise: toSafeInteger(row.mrpPaise, "mrpPaise"),
    sellingPricePaise: toSafeInteger(row.sellingPricePaise, "sellingPricePaise"),
    costPricePaise:
      row.costPricePaise !== null ? toSafeInteger(row.costPricePaise, "costPricePaise") : null,
    currency: assertInrCurrency(row.currency),
    weightGrams: row.weightGrams,
    lengthCm: row.lengthCm,
    widthCm: row.widthCm,
    heightCm: row.heightCm,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    attributeValues: row.attributeValues.map((av) => ({
      attributeId: av.attributeId,
      attributeCode: av.attribute.code,
      attributeName: av.attribute.name,
      attributeValueId: av.attributeValueId,
      valueCode: av.attributeValue.code,
      label: av.attributeValue.label,
      swatchHex: av.attributeValue.swatchHex,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminProductDetailDto(row: ProductDetailRow): AdminProductDetail {
  const primaryCategory = row.categories.find((c) => c.isPrimary);
  const mediaItems: ProductMediaItem[] = row.media.map((m) => ({
    id: m.id,
    productId: m.productId,
    colorAttributeValueId: m.colorAttributeValueId,
    variantId: m.variantId,
    mediaAssetId: m.mediaAssetId,
    role: m.role,
    isPrimary: m.isPrimary,
    sortOrder: m.sortOrder,
    createdAt: m.createdAt.toISOString(),
    mediaAsset: toMediaAssetDto(m.mediaAsset),
  }));

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    subtitle: row.subtitle,
    description: row.description,
    status: row.status,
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
    baseMrpPaise: toSafeInteger(row.baseMrpPaise, "baseMrpPaise"),
    baseSellingPricePaise: toSafeInteger(row.baseSellingPricePaise, "baseSellingPricePaise"),
    currency: assertInrCurrency(row.currency),
    isReturnable: row.isReturnable,
    returnWindowDays: row.returnWindowDays,
    sizeGuideId: row.sizeGuideId,
    categoryIds: row.categories.map((c) => c.categoryId),
    primaryCategoryId: primaryCategory?.categoryId ?? null,
    collectionIds: row.collections.map((c) => c.collectionId),
    tagIds: row.tags.map((t) => t.tagId),
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    variants: row.variants.map(toAdminVariantDto),
    media: mediaItems,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listAdminProductsPage(
  prisma: PrismaClient,
  query: AdminProductsQuery,
): Promise<AdminProductsPage> {
  const where: Prisma.ProductWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.categoryId ? { categories: { some: { categoryId: query.categoryId } } } : {}),
    ...(query.collectionId ? { collections: { some: { collectionId: query.collectionId } } } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" } },
            { slug: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const rows = await prisma.product.findMany({
    where,
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      baseMrpPaise: true,
      baseSellingPricePaise: true,
      currency: true,
      publishedAt: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: { variants: true },
      },
      media: {
        where: {
          role: "GALLERY_PRIMARY",
          mediaAsset: {
            assetType: "IMAGE",
            validationStatus: "READY",
          },
        },
        select: {
          mediaAsset: {
            select: { cdnUrl: true },
          },
        },
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
        take: 1,
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  const nextCursor = hasMore ? (page.at(-1)?.id ?? null) : null;

  return {
    items: page.map((row) => ({
      id: row.id,
      title: row.title,
      slug: row.slug,
      status: row.status,
      baseMrpPaise: toSafeInteger(row.baseMrpPaise, "baseMrpPaise"),
      baseSellingPricePaise: toSafeInteger(row.baseSellingPricePaise, "baseSellingPricePaise"),
      currency: assertInrCurrency(row.currency),
      variantCount: row._count.variants,
      primaryImageUrl: row.media[0]?.mediaAsset.cdnUrl ?? null,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
    nextCursor,
  };
}

export function findProductDetailById(
  prisma: PrismaClient | Prisma.TransactionClient,
  id: string,
): Promise<ProductDetailRow | null> {
  return prisma.product.findUnique({
    where: { id },
    select: PRODUCT_DETAIL_SELECT,
  });
}

export async function lockProductRowTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<{
  id: string;
  status: ProductStatus;
  slug: string;
  currency: string;
  publishedAt: Date | null;
} | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      status: ProductStatus;
      slug: string;
      currency: string;
      publishedAt: Date | null;
    }>
  >`
    SELECT id, status, slug, currency, published_at AS "publishedAt"
    FROM products
    WHERE id = ${id}::uuid
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

export async function verifySizeGuideExistsTx(
  tx: Prisma.TransactionClient,
  sizeGuideId: string,
): Promise<boolean> {
  const row = await tx.sizeGuide.findUnique({ where: { id: sizeGuideId }, select: { id: true } });
  return row !== null;
}

export async function findExistingCategoryIdsTx(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx.category.findMany({ where: { id: { in: ids } }, select: { id: true } });
  return rows.map((r) => r.id);
}

export async function findExistingCollectionIdsTx(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx.collection.findMany({ where: { id: { in: ids } }, select: { id: true } });
  return rows.map((r) => r.id);
}

export async function findExistingTagIdsTx(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx.tag.findMany({ where: { id: { in: ids } }, select: { id: true } });
  return rows.map((r) => r.id);
}

export function createProductTx(
  tx: Prisma.TransactionClient,
  data: Prisma.ProductUncheckedCreateInput,
): Promise<{ id: string }> {
  return tx.product.create({
    data,
    select: { id: true },
  });
}

export function updateProductTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.ProductUncheckedUpdateInput,
): Promise<{ id: string }> {
  return tx.product.update({
    where: { id },
    data,
    select: { id: true },
  });
}

export async function replaceProductCategoriesTx(
  tx: Prisma.TransactionClient,
  productId: string,
  categoryIds: string[],
  primaryCategoryId: string | null,
): Promise<void> {
  await tx.productCategory.deleteMany({ where: { productId } });
  if (categoryIds.length > 0) {
    await tx.productCategory.createMany({
      data: categoryIds.map((categoryId) => ({
        productId,
        categoryId,
        isPrimary: primaryCategoryId === categoryId,
      })),
    });
  }
}

export async function setPrimaryProductCategoryTx(
  tx: Prisma.TransactionClient,
  productId: string,
  primaryCategoryId: string | null,
): Promise<void> {
  await tx.productCategory.updateMany({
    where: { productId },
    data: { isPrimary: false },
  });
  if (primaryCategoryId !== null) {
    await tx.productCategory.update({
      where: { productId_categoryId: { productId, categoryId: primaryCategoryId } },
      data: { isPrimary: true },
    });
  }
}

export async function replaceProductCollectionsTx(
  tx: Prisma.TransactionClient,
  productId: string,
  collectionIds: string[],
): Promise<void> {
  await tx.collectionProduct.deleteMany({ where: { productId } });
  if (collectionIds.length > 0) {
    await tx.collectionProduct.createMany({
      data: collectionIds.map((collectionId, index) => ({
        collectionId,
        productId,
        sortOrder: index,
      })),
    });
  }
}

export async function replaceProductTagsTx(
  tx: Prisma.TransactionClient,
  productId: string,
  tagIds: string[],
): Promise<void> {
  await tx.productTag.deleteMany({ where: { productId } });
  if (tagIds.length > 0) {
    await tx.productTag.createMany({
      data: tagIds.map((tagId) => ({
        productId,
        tagId,
      })),
    });
  }
}

export function findAttributeValuesByIdsTx(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<Array<{ id: string; attributeId: string }>> {
  return tx.attributeValue.findMany({
    where: { id: { in: ids } },
    select: { id: true, attributeId: true },
  });
}

export function findConflictingVariantsTx(
  tx: Prisma.TransactionClient,
  productId: string,
  skus: string[],
  combinationHashes: string[],
): Promise<Array<{ sku: string; productId: string; combinationHash: string }>> {
  return tx.productVariant.findMany({
    where: {
      OR: [{ sku: { in: skus } }, { productId, combinationHash: { in: combinationHashes } }],
    },
    select: { sku: true, productId: true, combinationHash: true },
  });
}

export function findDefaultWarehouseTx(
  tx: Prisma.TransactionClient,
): Promise<{ id: string } | null> {
  return tx.warehouse.findFirst({
    where: { isDefault: true },
    select: { id: true },
  });
}

export async function createVariantWithRelationsTx(
  tx: Prisma.TransactionClient,
  data: Prisma.ProductVariantUncheckedCreateInput,
  attributeValues: Array<{ attributeId: string; attributeValueId: string }>,
): Promise<void> {
  await tx.productVariant.create({
    data: {
      ...data,
      attributeValues: {
        createMany: {
          data: attributeValues,
        },
      },
    },
    select: { id: true },
  });
}

export async function createInventoryLevelsTx(
  tx: Prisma.TransactionClient,
  rows: Prisma.InventoryLevelCreateManyInput[],
): Promise<void> {
  if (rows.length === 0) return;
  await tx.inventoryLevel.createMany({ data: rows });
}

export function findVariantsByIdsTx(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<VariantRow[]> {
  return tx.productVariant.findMany({
    where: { id: { in: ids } },
    select: VARIANT_SELECT,
    orderBy: [{ sortOrder: "asc" }, { sku: "asc" }],
  });
}

export function findVariantByIdTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<VariantRow | null> {
  return tx.productVariant.findUnique({
    where: { id },
    select: VARIANT_SELECT,
  });
}

export function updateVariantTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.ProductVariantUncheckedUpdateInput,
): Promise<VariantRow> {
  return tx.productVariant.update({
    where: { id },
    data,
    select: VARIANT_SELECT,
  });
}

export function findProductForPublishTx(tx: Prisma.TransactionClient, id: string) {
  return tx.product.findUnique({
    where: { id },
    select: {
      id: true,
      slug: true,
      status: true,
      hsnCode: true,
      countryOfOrigin: true,
      genericName: true,
      manufacturerDetails: true,
      netQuantity: true,
      publishedAt: true,
      categories: { select: { categoryId: true } },
      variants: {
        select: {
          isActive: true,
          sku: true,
          mrpPaise: true,
          sellingPricePaise: true,
        },
      },
      media: {
        select: {
          role: true,
          mediaAsset: {
            select: {
              assetType: true,
              validationStatus: true,
            },
          },
        },
      },
    },
  });
}

export async function emitProductOutboxEventTx(
  tx: Prisma.TransactionClient,
  input: {
    id: string;
    productId: string;
    slug: string;
    eventType: "catalog.product.published" | "catalog.product.unpublished";
    status: ProductStatus;
  },
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      id: input.id,
      aggregateType: "PRODUCT",
      aggregateId: input.productId,
      eventType: input.eventType,
      payloadJson: {
        productId: input.productId,
        slug: input.slug,
        status: input.status,
      },
      status: "PENDING",
    },
  });
}
