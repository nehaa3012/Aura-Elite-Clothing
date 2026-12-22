import {
  mediaAssetMetadataSchema,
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
} from "@aura/db";
import { toSafeInteger } from "@aura/utils";

export const MEDIA_ASSET_SELECT = {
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
} satisfies Prisma.MediaAssetSelect;

export const PRODUCT_MEDIA_SELECT = {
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
    select: MEDIA_ASSET_SELECT,
  },
} satisfies Prisma.ProductMediaSelect;

export type MediaAssetRow = {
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

export type ProductMediaRow = {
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
};

type DbClient = PrismaClient | Prisma.TransactionClient;

export function toMediaAssetDto(asset: MediaAssetRow): MediaAssetDto {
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

export function toProductMediaItemDto(row: ProductMediaRow): ProductMediaItem {
  return {
    id: row.id,
    productId: row.productId,
    colorAttributeValueId: row.colorAttributeValueId,
    variantId: row.variantId,
    mediaAssetId: row.mediaAssetId,
    role: row.role,
    isPrimary: row.isPrimary,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    mediaAsset: toMediaAssetDto(row.mediaAsset),
  };
}

export async function productExists(db: DbClient, productId: string): Promise<boolean> {
  const row = await db.product.findUnique({ where: { id: productId }, select: { id: true } });
  return row !== null;
}

export async function findAttributeValueForColorScopeTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<{ id: string; attributeCode: string; displayType: string } | null> {
  const row = await tx.attributeValue.findUnique({
    where: { id },
    select: {
      id: true,
      attribute: {
        select: { code: true, displayType: true },
      },
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    attributeCode: row.attribute.code,
    displayType: row.attribute.displayType,
  };
}

export async function variantBelongsToProductTx(
  tx: Prisma.TransactionClient,
  productId: string,
  variantId: string,
): Promise<boolean> {
  const row = await tx.productVariant.findFirst({
    where: { id: variantId, productId },
    select: { id: true },
  });
  return row !== null;
}

export function findMediaAssetById(db: DbClient, id: string): Promise<MediaAssetRow | null> {
  return db.mediaAsset.findUnique({
    where: { id },
    select: MEDIA_ASSET_SELECT,
  });
}

export async function lockMediaAssetRowTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM media_assets WHERE id = ${id}::uuid FOR UPDATE
  `;
  return rows.length > 0;
}

export function createPendingMediaAsset(
  db: DbClient,
  data: Prisma.MediaAssetUncheckedCreateInput,
): Promise<MediaAssetRow> {
  return db.mediaAsset.create({
    data,
    select: MEDIA_ASSET_SELECT,
  });
}

export async function transitionMediaPendingToProcessing(
  db: DbClient,
  id: string,
): Promise<number> {
  const result = await db.mediaAsset.updateMany({
    where: { id, validationStatus: "PENDING" },
    data: { validationStatus: "PROCESSING", validationError: null },
  });
  return result.count;
}

export async function revertMediaProcessingToPending(db: DbClient, id: string): Promise<void> {
  await db.mediaAsset.updateMany({
    where: { id, validationStatus: "PROCESSING" },
    data: { validationStatus: "PENDING" },
  });
}

export async function markMediaAssetRejected(
  db: DbClient,
  id: string,
  validationError: string,
): Promise<void> {
  await db.mediaAsset.updateMany({
    where: {
      id,
      validationStatus: { in: ["PENDING", "PROCESSING"] },
    },
    data: {
      validationStatus: "REJECTED",
      validationError,
    },
  });
}

export function updateMediaAssetTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.MediaAssetUncheckedUpdateInput,
): Promise<MediaAssetRow> {
  return tx.mediaAsset.update({
    where: { id },
    data,
    select: MEDIA_ASSET_SELECT,
  });
}

export function createProductMediaTx(
  tx: Prisma.TransactionClient,
  data: Prisma.ProductMediaUncheckedCreateInput,
): Promise<ProductMediaRow> {
  return tx.productMedia.create({
    data,
    select: PRODUCT_MEDIA_SELECT,
  });
}

export function findProductMediaByIdForProductTx(
  tx: Prisma.TransactionClient,
  productId: string,
  productMediaId: string,
): Promise<ProductMediaRow | null> {
  return tx.productMedia.findFirst({
    where: { id: productMediaId, productId },
    select: PRODUCT_MEDIA_SELECT,
  });
}

export function countProductMediaAttachmentsTx(
  tx: Prisma.TransactionClient,
  mediaAssetId: string,
): Promise<number> {
  return tx.productMedia.count({ where: { mediaAssetId } });
}

export function findProductMediaByIdsForProductTx(
  tx: Prisma.TransactionClient,
  productId: string,
  ids: string[],
): Promise<
  Array<{
    id: string;
    colorAttributeValueId: string | null;
    role: ProductMediaRole;
    mediaAsset: { validationStatus: MediaValidationStatus };
  }>
> {
  return tx.productMedia.findMany({
    where: { productId, id: { in: ids } },
    select: {
      id: true,
      colorAttributeValueId: true,
      role: true,
      mediaAsset: { select: { validationStatus: true } },
    },
  });
}

export function updateProductMediaTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.ProductMediaUncheckedUpdateInput,
): Promise<void> {
  return tx.productMedia
    .update({
      where: { id },
      data,
      select: { id: true },
    })
    .then(() => undefined);
}

export function listProductMediaByProductIdTx(
  tx: Prisma.TransactionClient,
  productId: string,
): Promise<ProductMediaRow[]> {
  return tx.productMedia.findMany({
    where: { productId },
    select: PRODUCT_MEDIA_SELECT,
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
}

export async function deleteProductMediaTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<void> {
  await tx.productMedia.delete({ where: { id } });
}
