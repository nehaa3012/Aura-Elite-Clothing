import type { PrismaClient } from "@aura/db";
import type { Logger } from "@aura/logger";
import type { StorageProvider } from "@aura/storage";
import { PENDING_UPLOAD_PREFIX } from "./processor.js";

export const STALE_PENDING_MEDIA_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 100;

/**
 * Note: Intentionally omits `publicBucket` so cleanup can never delete promoted objects
 * from `S3_BUCKET`.
 */
export interface MediaCleanupDeps {
  prisma: PrismaClient;
  storage: StorageProvider;
  logger: Logger;
  privateBucket: string;
  now?: () => Date;
  maxAgeMs?: number;
  batchSize?: number;
}

export interface MediaCleanupSummary {
  scanned: number;
  cleaned: number;
  skippedUnsafeKey: number;
  failed: number;
}

/**
 * Removes orphaned PENDING / PROCESSING quarantine uploads older than 24h.
 * Deletes strictly from `deps.privateBucket` (`uploads/pending/*` only) and marks rows
 * `REJECTED` instead of hard-deleting so `poster_asset_id` / `product_media` RESTRICT FKs
 * are never violated.
 */
export async function cleanupStalePendingMedia(
  deps: MediaCleanupDeps,
): Promise<MediaCleanupSummary> {
  const now = deps.now?.() ?? new Date();
  const maxAgeMs = deps.maxAgeMs ?? STALE_PENDING_MEDIA_MAX_AGE_MS;
  const batchSize = deps.batchSize ?? DEFAULT_BATCH_SIZE;
  const cutoff = new Date(now.getTime() - maxAgeMs);

  const staleRows = await deps.prisma.mediaAsset.findMany({
    where: {
      validationStatus: { in: ["PENDING", "PROCESSING"] },
      updatedAt: { lt: cutoff },
    },
    orderBy: { updatedAt: "asc" },
    take: batchSize,
    select: {
      id: true,
      storageKey: true,
    },
  });

  const summary: MediaCleanupSummary = {
    scanned: staleRows.length,
    cleaned: 0,
    skippedUnsafeKey: 0,
    failed: 0,
  };

  for (const row of staleRows) {
    if (!row.storageKey.startsWith(PENDING_UPLOAD_PREFIX)) {
      summary.skippedUnsafeKey += 1;
      deps.logger.warn(
        { mediaAssetId: row.id, storageKey: row.storageKey },
        "Skipping S3 delete for stale media asset with non-quarantine key",
      );
      await deps.prisma.mediaAsset.updateMany({
        where: {
          id: row.id,
          validationStatus: { in: ["PENDING", "PROCESSING"] },
        },
        data: {
          validationStatus: "REJECTED",
          validationError: "Upload expired before validation",
        },
      });
      continue;
    }

    try {
      await deps.storage.deleteObject({
        bucket: deps.privateBucket,
        key: row.storageKey,
      });
    } catch (err) {
      summary.failed += 1;
      deps.logger.warn(
        { mediaAssetId: row.id, key: row.storageKey, err },
        "Failed to delete stale quarantine object from private bucket; will retry next cycle",
      );
      continue;
    }

    const updated = await deps.prisma.mediaAsset.updateMany({
      where: {
        id: row.id,
        validationStatus: { in: ["PENDING", "PROCESSING"] },
      },
      data: {
        validationStatus: "REJECTED",
        validationError: "Upload expired before validation",
      },
    });

    if (updated.count > 0) {
      summary.cleaned += 1;
    }
  }

  return summary;
}
