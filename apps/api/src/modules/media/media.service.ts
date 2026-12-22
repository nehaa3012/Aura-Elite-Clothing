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
import { lockProductRowTx } from "../products/products.repository.js";
import { assertProductCompleteTx } from "../products/products.service.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  countProductMediaAttachmentsTx,
  createPendingMediaAsset,
  createProductMediaTx,
  deleteProductMediaTx,
  findAttributeValueForColorScopeTx,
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
  audit: AdminAuditContext,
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

  // Commit PENDING row + audit log before calling S3 presign (never hold DB tx open across S3).
  await deps.prisma.$transaction(async (tx) => {
    await createPendingMediaAsset(tx, {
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

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "media.presigned",
      entityType: "media_asset",
      entityId: mediaAssetId,
      after: {
        productId: body.productId,
        role: body.role,
        assetType: body.assetType,
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
        storageKey,
        lodTier: body.lodTier ?? null,
        posterAssetId: body.posterAssetId ?? null,
      },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });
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
  audit: AdminAuditContext,
): Promise<ConfirmMediaResponse> {
  const mediaQueue = requireMediaQueue(deps);

  // Atomic idempotent PENDING -> PROCESSING transition + audit log before enqueue (no DB tx across BullMQ).
  const txResult = await deps.prisma.$transaction(async (tx) => {
    const transitioned = await transitionMediaPendingToProcessing(tx, mediaAssetId);
    const row = await findMediaAssetById(tx, mediaAssetId);

    if (!row) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Media asset not found.",
      });
    }

    if (transitioned === 0) {
      return { kind: "already_handled" as const, row };
    }

    const parsedKey = parsePendingStorageKey(row.storageKey);
    if (!parsedKey) {
      await markMediaAssetRejected(tx, row.id, "Invalid quarantine storage key");
      return { kind: "invalid_key" as const, row };
    }

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "media.confirmed",
      entityType: "media_asset",
      entityId: row.id,
      before: { validationStatus: "PENDING" },
      after: {
        validationStatus: "PROCESSING",
        productId: parsedKey.productId,
        role: parsedKey.role,
        storageKey: row.storageKey,
      },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });

    return { kind: "enqueuing" as const, row, parsedKey };
  });

  if (txResult.kind === "already_handled") {
    return {
      id: txResult.row.id,
      validationStatus: txResult.row.validationStatus,
      validationError: txResult.row.validationError,
      enqueued: false,
    };
  }

  if (txResult.kind === "invalid_key") {
    throw new AppError({
      statusCode: 422,
      code: "MEDIA_INVALID",
      message: "Media asset has an invalid quarantine storage key.",
    });
  }

  const { row, parsedKey } = txResult;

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
    } else if (
      body.posterAssetId === null &&
      (current.assetType === "GLB_MODEL" || current.assetType === "VIDEO")
    ) {
      const attachmentCount = await countProductMediaAttachmentsTx(tx, mediaAssetId);
      if (attachmentCount > 0) {
        throw new AppError({
          statusCode: 422,
          code: "POSTER_REQUIRED",
          message: "Cannot remove posterAssetId from an attached GLB_MODEL or VIDEO asset.",
        });
      }
    }

    const updateData: Prisma.MediaAssetUncheckedUpdateInput = {};

    if (body.altText !== undefined) {
      updateData.altText = body.altText;
    }

    if (body.posterAssetId !== undefined) {
      updateData.posterAssetId = body.posterAssetId;
    }

    if (body.hookCalibration !== undefined) {
      let existingMeta: Record<string, unknown> = {};
      if (current.metadataJson !== null) {
        const parsed = mediaAssetMetadataSchema.safeParse(current.metadataJson);
        if (parsed.success) {
          existingMeta = parsed.data;
        } else {
          deps.logger.warn(
            { mediaAssetId, issues: parsed.error.issues },
            "Existing media metadataJson failed schema validation; replacing with sanitized metadata",
          );
        }
      }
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
        const attrVal = await findAttributeValueForColorScopeTx(tx, body.colorAttributeValueId);
        if (!attrVal) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Color attribute value not found.",
          });
        }
        if (attrVal.attributeCode !== "color" && attrVal.displayType !== "SWATCH") {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "colorAttributeValueId must belong to a color/swatch attribute.",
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
          if (row.mediaAsset.validationStatus === "REJECTED") {
            throw new AppError({
              statusCode: 422,
              code: "MEDIA_INVALID",
              message: "Cannot mark a rejected media asset as primary.",
            });
          }
          if (row.mediaAsset.validationStatus !== "READY") {
            throw new AppError({
              statusCode: 422,
              code: "MEDIA_NOT_READY",
              message: "Only READY media assets can be marked as primary.",
            });
          }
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
    const lockedProduct = await lockProductRowTx(tx, productId);
    const existing = await findProductMediaByIdForProductTx(tx, productId, productMediaId);
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Product media item not found for this product.",
      });
    }

    await deleteProductMediaTx(tx, existing.id);

    if (lockedProduct?.status === "ACTIVE") {
      await assertProductCompleteTx(tx, productId);
    }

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
