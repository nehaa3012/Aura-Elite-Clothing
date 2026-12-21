import {
  mediaAssetMetadataSchema,
  productMediaRoleSchema,
  uuidSchema,
  type AttachProductMediaBody,
  type ConfirmMediaResponse,
  type MediaAssetDto,
  type PresignMediaBody,
  type PresignMediaResponse,
  type ProductMediaItem,
  type ProductMediaListResponse,
  type ReorderProductMediaBody,
  type UpdateMediaMetadataBody,
} from "@aura/contracts";
import type { Prisma } from "@aura/db";
import type { MediaValidationQueue } from "@aura/queue";
import type { StorageProvider } from "@aura/storage";
import { generateUuidV7 } from "@aura/utils";
import { AppError } from "../../errors/app-error.js";
import { type AdminAuditContext, isPrismaUniqueViolation } from "../admin/admin-helpers.js";
import { recordAudit } from "../audit/audit.service.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  attributeValueExistsTx,
  createPendingMediaAsset,
  createProductMediaTx,
  deleteProductMediaTx,
  findMediaAssetById,
  findProductMediaByIdForProductTx,
  findProductMediaByIdsForProductTx,
  listProductMediaByProductIdTx,
  lockMediaAssetRowTx,
  markMediaAssetRejected,
  productExists,
  revertMediaProcessingToPending,
  toMediaAssetDto,
  toProductMediaItemDto,
  transitionMediaPendingToProcessing,
  updateMediaAssetTx,
  updateProductMediaTx,
  variantBelongsToProductTx,
} from "./media.repository.js";

export interface MediaServiceDeps extends StaffServiceDeps {
  storage?: StorageProvider;
  mediaQueue?: MediaValidationQueue;
}

const PRESIGN_EXPIRES_IN_SECONDS = 300;

const MIME_TO_EXT: Readonly<Record<string, string>> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/avif": ".avif",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "model/gltf-binary": ".glb",
  "application/json": ".json",
};

const PENDING_KEY_PATTERN =
  /^uploads\/pending\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([A-Z0-9_]+)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/i;

function requireStorage(deps: MediaServiceDeps): StorageProvider {
  if (!deps.storage) {
    throw new AppError({
      statusCode: 503,
      code: "PROVIDER_UNAVAILABLE",
      message: "Media storage provider is not configured.",
    });
  }
  return deps.storage;
}

function requireMediaQueue(deps: MediaServiceDeps): MediaValidationQueue {
  if (!deps.mediaQueue) {
    throw new AppError({
      statusCode: 503,
      code: "PROVIDER_UNAVAILABLE",
      message: "Media validation queue is not configured.",
    });
  }
  return deps.mediaQueue;
}

function parsePendingStorageKey(storageKey: string): { productId: string; role: string } | null {
  const match = PENDING_KEY_PATTERN.exec(storageKey);
  if (!match) return null;
  const parsedProductId = uuidSchema.safeParse(match[1]);
  const parsedRole = productMediaRoleSchema.safeParse(match[2]);
  if (!parsedProductId.success || !parsedRole.success) return null;
  return { productId: parsedProductId.data, role: parsedRole.data };
}

async function assertReadyImagePoster(
  tx: Prisma.TransactionClient,
  posterAssetId: string,
  selfAssetId?: string,
): Promise<void> {
  if (selfAssetId && posterAssetId === selfAssetId) {
    throw new AppError({
      statusCode: 422,
      code: "MEDIA_INVALID",
      message: "A media asset cannot reference itself as its poster.",
    });
  }

  const poster = await findMediaAssetById(tx, posterAssetId);
  if (!poster || poster.assetType !== "IMAGE" || poster.validationStatus !== "READY") {
    throw new AppError({
      statusCode: 422,
      code: "POSTER_REQUIRED",
      message: "posterAssetId must reference a READY IMAGE media asset.",
    });
  }
}

export async function presignMediaUpload(
  deps: MediaServiceDeps,
  body: PresignMediaBody,
): Promise<PresignMediaResponse> {
  const storage = requireStorage(deps);

  const ext = MIME_TO_EXT[body.mimeType];
  if (!ext) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: `Unsupported MIME type: ${body.mimeType}`,
    });
  }

  const exists = await productExists(deps.prisma, body.productId);
  if (!exists) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Product not found.",
    });
  }

  if (body.posterAssetId) {
    const poster = await findMediaAssetById(deps.prisma, body.posterAssetId);
    if (!poster) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Poster media asset not found.",
      });
    }
    if (poster.assetType !== "IMAGE" || poster.validationStatus === "REJECTED") {
      throw new AppError({
        statusCode: 422,
        code: "MEDIA_INVALID",
        message: "posterAssetId must reference a non-rejected IMAGE asset.",
      });
    }
  }

  const mediaAssetId = generateUuidV7();
  const storageKey = `uploads/pending/${body.productId}/${body.role}/${mediaAssetId}${ext}`;

  // Create PENDING row first so no DB transaction stays open across S3 presign.
  await createPendingMediaAsset(deps.prisma, {
    id: mediaAssetId,
    storageKey,
    cdnUrl: null,
    assetType: body.assetType,
    mimeType: body.mimeType,
    sizeBytes: BigInt(body.sizeBytes),
    lodTier: body.lodTier ?? null,
    altText: body.altText ?? null,
    posterAssetId: body.posterAssetId ?? null,
    validationStatus: "PENDING",
  });

  try {
    const presigned = await storage.createPresignedPut({
      bucket: deps.env.S3_PRIVATE_BUCKET,
      key: storageKey,
      contentType: body.mimeType,
      contentLength: body.sizeBytes,
      expiresInSeconds: PRESIGN_EXPIRES_IN_SECONDS,
    });

    return {
      mediaAssetId,
      uploadUrl: presigned.url,
      method: presigned.method,
      headers: presigned.headers,
      storageKey,
      expiresAt: presigned.expiresAt,
    };
  } catch (err) {
    await markMediaAssetRejected(deps.prisma, mediaAssetId, "Failed to generate upload URL").catch(
      (markErr) => {
        deps.logger.warn(
          { mediaAssetId, err: markErr },
          "Failed to mark media asset rejected after presign error",
        );
      },
    );
    throw err;
  }
}

export async function confirmMediaUpload(
  deps: MediaServiceDeps,
  mediaAssetId: string,
): Promise<ConfirmMediaResponse> {
  const mediaQueue = requireMediaQueue(deps);

  // Atomic idempotent PENDING -> PROCESSING transition guarantees at most one enqueue.
  const transitioned = await transitionMediaPendingToProcessing(deps.prisma, mediaAssetId);
  const row = await findMediaAssetById(deps.prisma, mediaAssetId);

  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Media asset not found.",
    });
  }

  if (transitioned === 0) {
    return {
      id: row.id,
      validationStatus: row.validationStatus,
      validationError: row.validationError,
      enqueued: false,
    };
  }

  const parsedKey = parsePendingStorageKey(row.storageKey);
  if (!parsedKey) {
    await markMediaAssetRejected(deps.prisma, row.id, "Invalid quarantine storage key");
    throw new AppError({
      statusCode: 422,
      code: "MEDIA_INVALID",
      message: "Media asset has an invalid quarantine storage key.",
    });
  }

  try {
    await mediaQueue.add(
      "validate-media",
      {
        mediaAssetId: row.id,
        productId: parsedKey.productId,
        role: parsedKey.role,
      },
      { jobId: row.id },
    );
  } catch (err) {
    deps.logger.error(
      { mediaAssetId: row.id, err },
      "Failed to enqueue media validation job; reverting asset status to PENDING",
    );
    await revertMediaProcessingToPending(deps.prisma, row.id).catch((revertErr) => {
      deps.logger.warn(
        { mediaAssetId: row.id, err: revertErr },
        "Failed to revert media asset status to PENDING after enqueue failure",
      );
    });
    throw err;
  }

  return {
    id: row.id,
    validationStatus: "PROCESSING",
    validationError: null,
    enqueued: true,
  };
}

export async function getMediaAsset(
  deps: MediaServiceDeps,
  mediaAssetId: string,
): Promise<MediaAssetDto> {
  const row = await findMediaAssetById(deps.prisma, mediaAssetId);
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Media asset not found.",
    });
  }
  return toMediaAssetDto(row);
}

export async function updateMediaMetadata(
  deps: MediaServiceDeps,
  mediaAssetId: string,
  body: UpdateMediaMetadataBody,
  audit: AdminAuditContext,
): Promise<MediaAssetDto> {
  return deps.prisma.$transaction(async (tx) => {
    const locked = await lockMediaAssetRowTx(tx, mediaAssetId);
    if (!locked) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Media asset not found.",
      });
    }

    const current = await findMediaAssetById(tx, mediaAssetId);
    if (!current) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Media asset not found.",
      });
    }

    if (body.posterAssetId !== undefined && body.posterAssetId !== null) {
      await assertReadyImagePoster(tx, body.posterAssetId, mediaAssetId);
    }

    const updateData: Prisma.MediaAssetUncheckedUpdateInput = {};

    if (body.altText !== undefined) {
      updateData.altText = body.altText;
    }

    if (body.posterAssetId !== undefined) {
      updateData.posterAssetId = body.posterAssetId;
    }

    if (body.hookCalibration !== undefined) {
      const existingMeta =
        current.metadataJson !== null ? mediaAssetMetadataSchema.parse(current.metadataJson) : {};
      const merged = mediaAssetMetadataSchema.parse({
        ...existingMeta,
        hookCalibration: body.hookCalibration,
      });
      updateData.metadataJson = merged;
    }

    const updated = await updateMediaAssetTx(tx, mediaAssetId, updateData);
    const beforeDto = toMediaAssetDto(current);
    const afterDto = toMediaAssetDto(updated);

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "media.metadata_updated",
      entityType: "media_asset",
      entityId: mediaAssetId,
      before: {
        altText: beforeDto.altText,
        posterAssetId: beforeDto.posterAssetId,
        metadataJson: beforeDto.metadataJson,
      },
      after: {
        altText: afterDto.altText,
        posterAssetId: afterDto.posterAssetId,
        metadataJson: afterDto.metadataJson,
      },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });

    return afterDto;
  });
}

export async function attachProductMedia(
  deps: MediaServiceDeps,
  productId: string,
  body: AttachProductMediaBody,
  audit: AdminAuditContext,
): Promise<ProductMediaItem> {
  try {
    return await deps.prisma.$transaction(async (tx) => {
      if (!(await productExists(tx, productId))) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Product not found.",
        });
      }

      const asset = await findMediaAssetById(tx, body.mediaAssetId);
      if (!asset) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Media asset not found.",
        });
      }

      if (asset.validationStatus === "REJECTED") {
        throw new AppError({
          statusCode: 422,
          code: "MEDIA_INVALID",
          message: "Cannot attach a rejected media asset.",
        });
      }

      if (body.isPrimary && asset.validationStatus !== "READY") {
        throw new AppError({
          statusCode: 422,
          code: "MEDIA_NOT_READY",
          message: "Only READY media assets can be marked as primary.",
        });
      }

      if (body.colorAttributeValueId) {
        if (!(await attributeValueExistsTx(tx, body.colorAttributeValueId))) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Color attribute value not found.",
          });
        }
      }

      if (body.variantId) {
        if (!(await variantBelongsToProductTx(tx, productId, body.variantId))) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Variant not found for this product.",
          });
        }
      }

      const effectivePosterAssetId =
        body.posterAssetId !== undefined ? body.posterAssetId : asset.posterAssetId;

      if (asset.assetType === "GLB_MODEL" || asset.assetType === "VIDEO") {
        if (!effectivePosterAssetId) {
          throw new AppError({
            statusCode: 422,
            code: "POSTER_REQUIRED",
            message: "GLB_MODEL and VIDEO assets require a READY IMAGE posterAssetId.",
          });
        }
        await assertReadyImagePoster(tx, effectivePosterAssetId, asset.id);
      } else if (body.posterAssetId !== undefined && body.posterAssetId !== null) {
        await assertReadyImagePoster(tx, body.posterAssetId, asset.id);
      }

      if (body.posterAssetId !== undefined && body.posterAssetId !== asset.posterAssetId) {
        await updateMediaAssetTx(tx, asset.id, { posterAssetId: body.posterAssetId });
      }

      const created = await createProductMediaTx(tx, {
        id: generateUuidV7(),
        productId,
        colorAttributeValueId: body.colorAttributeValueId ?? null,
        variantId: body.variantId ?? null,
        mediaAssetId: asset.id,
        role: body.role,
        isPrimary: body.isPrimary,
        sortOrder: body.sortOrder,
      });

      const dto = toProductMediaItemDto(created);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "product_media.attached",
        entityType: "product_media",
        entityId: dto.id,
        after: {
          productId: dto.productId,
          mediaAssetId: dto.mediaAssetId,
          role: dto.role,
          colorAttributeValueId: dto.colorAttributeValueId,
          variantId: dto.variantId,
          isPrimary: dto.isPrimary,
          sortOrder: dto.sortOrder,
          posterAssetId: dto.mediaAsset.posterAssetId,
        },
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return dto;
    });
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A primary media asset already exists for this product, color, and role.",
      });
    }
    throw err;
  }
}

export async function reorderProductMedia(
  deps: MediaServiceDeps,
  productId: string,
  body: ReorderProductMediaBody,
  audit: AdminAuditContext,
): Promise<ProductMediaListResponse> {
  const requestedIds = body.items.map((item) => item.productMediaId);
  if (new Set(requestedIds).size !== requestedIds.length) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Duplicate productMediaId entries are not allowed in reorder payload.",
    });
  }

  try {
    return await deps.prisma.$transaction(async (tx) => {
      if (!(await productExists(tx, productId))) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Product not found.",
        });
      }

      const found = await findProductMediaByIdsForProductTx(tx, productId, requestedIds);
      if (found.length !== requestedIds.length) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "One or more product media items were not found for this product.",
        });
      }

      const foundById = new Map(found.map((row) => [row.id, row]));
      const primaryScopes = new Set<string>();
      for (const item of body.items) {
        if (item.isPrimary === true) {
          const row = foundById.get(item.productMediaId)!;
          const scopeKey = `${row.colorAttributeValueId ?? "__NULL__"}:${row.role}`;
          if (primaryScopes.has(scopeKey)) {
            throw new AppError({
              statusCode: 409,
              code: "CONFLICT",
              message: "Only one primary media asset is allowed per product, color, and role.",
            });
          }
          primaryScopes.add(scopeKey);
        }
      }

      // Apply explicit demotions before promotions so primary swaps never hit the partial unique index transiently.
      const demotions = body.items.filter((item) => item.isPrimary === false);
      const remaining = body.items.filter((item) => item.isPrimary !== false);

      for (const item of demotions) {
        await updateProductMediaTx(tx, item.productMediaId, {
          sortOrder: item.sortOrder,
          isPrimary: false,
        });
      }

      for (const item of remaining) {
        await updateProductMediaTx(tx, item.productMediaId, {
          sortOrder: item.sortOrder,
          ...(item.isPrimary !== undefined ? { isPrimary: item.isPrimary } : {}),
        });
      }

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "product_media.reordered",
        entityType: "product",
        entityId: productId,
        after: { items: body.items },
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      const items = await listProductMediaByProductIdTx(tx, productId);
      return { items: items.map(toProductMediaItemDto) };
    });
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A primary media asset already exists for this product, color, and role.",
      });
    }
    throw err;
  }
}

export async function detachProductMedia(
  deps: MediaServiceDeps,
  productId: string,
  productMediaId: string,
  audit: AdminAuditContext,
): Promise<void> {
  await deps.prisma.$transaction(async (tx) => {
    const existing = await findProductMediaByIdForProductTx(tx, productId, productMediaId);
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Product media item not found for this product.",
      });
    }

    await deleteProductMediaTx(tx, existing.id);

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "product_media.detached",
      entityType: "product_media",
      entityId: existing.id,
      before: {
        productId: existing.productId,
        mediaAssetId: existing.mediaAssetId,
        role: existing.role,
        colorAttributeValueId: existing.colorAttributeValueId,
        variantId: existing.variantId,
        isPrimary: existing.isPrimary,
        sortOrder: existing.sortOrder,
      },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });
  });
}
