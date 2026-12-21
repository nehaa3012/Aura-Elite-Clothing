import { createHash, randomUUID } from "node:crypto";
import {
  MEDIA_UPLOAD_LIMITS,
  mediaAssetMetadataSchema,
  productMediaRoleSchema,
  turntable360ManifestSchema,
  uuidSchema,
} from "@aura/contracts";
import { Prisma, type PrismaClient } from "@aura/db";
import type { Logger } from "@aura/logger";
import type { MediaValidationJobData, Redis } from "@aura/queue";
import {
  DEFAULT_IMMUTABLE_CACHE_CONTROL,
  StorageObjectTooLargeError,
  type StorageProvider,
} from "@aura/storage";
import { DEFAULT_GLB_LIMITS, GLB_LIMITS_BY_LOD, validateGlbBinary } from "./glb-validator.js";
import { validateAndNormalizeImage } from "./image-validator.js";
import { validateVideoHeader } from "./video-validator.js";

export const PENDING_UPLOAD_PREFIX = "uploads/pending/";
export const MEDIA_VALIDATION_LOCK_TTL_SECONDS = 300;
const MAX_ERROR_LENGTH = 500;
const GENERIC_PROCESSING_ERROR = "Media validation failed due to a storage or processing error";
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

export interface MediaValidationLockClient {
  set: Redis["set"];
  eval: Redis["eval"];
}

export interface MediaProcessorDeps {
  prisma: PrismaClient;
  storage: StorageProvider;
  redis: MediaValidationLockClient;
  logger: Logger;
  publicBucket: string;
  privateBucket: string;
}

export interface ProcessMediaValidationOptions {
  /**
   * When true, unexpected/transient errors exhaust retries, mark the row REJECTED
   * with a generic safe message, and delete the pending quarantine object.
   * When false (default), transient errors leave the row intact and pending object
   * untouched and rethrow so BullMQ retries the job.
   */
  isFinalAttempt?: boolean;
}

function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function sanitizeErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  let cleaned = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += raw[i];
    }
  }
  const trimmed = cleaned.trim();
  return (trimmed.length > 0 ? trimmed : fallback).slice(0, MAX_ERROR_LENGTH);
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

class QuarantineObjectMissingError extends Error {
  constructor() {
    super("Uploaded media object was not found in quarantine storage");
    this.name = "QuarantineObjectMissingError";
  }
}

function isNoSuchKeyError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) {
    return false;
  }
  const candidate = err as {
    name?: unknown;
    Code?: unknown;
    code?: unknown;
  };
  return (
    candidate.name === "NoSuchKey" ||
    candidate.Code === "NoSuchKey" ||
    candidate.code === "NoSuchKey"
  );
}

async function releaseValidationLock(
  deps: MediaProcessorDeps,
  lockKey: string,
  lockToken: string,
  mediaAssetId: string,
): Promise<void> {
  try {
    await deps.redis.eval(RELEASE_LOCK_LUA, 1, lockKey, lockToken);
  } catch (err) {
    deps.logger.warn({ mediaAssetId, lockKey, err }, "Failed to release media validation lock");
  }
}

async function rejectMediaAsset(
  prisma: PrismaClient,
  mediaAssetId: string,
  reason: string,
): Promise<void> {
  await prisma.mediaAsset.updateMany({
    where: {
      id: mediaAssetId,
      validationStatus: { in: ["PENDING", "PROCESSING"] },
    },
    data: {
      validationStatus: "REJECTED",
      validationError: sanitizeErrorMessage(new Error(reason), "Media validation failed"),
    },
  });
}

function parseExistingMetadata(raw: Prisma.JsonValue | null) {
  if (raw === null) {
    return {};
  }
  const parsed = mediaAssetMetadataSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

interface ValidatedPromotionPayload {
  body: Buffer;
  contentType: string;
  ext: string;
  width?: number;
  height?: number;
  dominantColor?: string;
  triangleCount?: number;
  textureMaxDim?: number | null;
  compressionCodec?: string | null;
  metadataJson?: Prisma.InputJsonValue;
}

async function validateMediaAssetPayload(
  deps: MediaProcessorDeps,
  row: {
    id: string;
    assetType: string;
    mimeType: string;
    lodTier: "HERO" | "STANDARD" | "MOBILE" | null;
    metadataJson: Prisma.JsonValue | null;
  },
  rawBytes: Buffer,
): Promise<{ ok: true; payload: ValidatedPromotionPayload } | { ok: false; error: string }> {
  switch (row.assetType) {
    case "IMAGE": {
      const res = await validateAndNormalizeImage(rawBytes, row.mimeType);
      if (!res.ok) {
        return res;
      }
      return {
        ok: true,
        payload: {
          body: res.buffer,
          contentType: res.mimeType,
          ext: res.ext,
          width: res.width,
          height: res.height,
          dominantColor: res.dominantColor,
        },
      };
    }

    case "GLB_MODEL": {
      if (row.mimeType.trim().toLowerCase() !== "model/gltf-binary") {
        return { ok: false, error: `Unsupported GLB MIME type: ${row.mimeType}` };
      }
      const limits = row.lodTier ? GLB_LIMITS_BY_LOD[row.lodTier] : DEFAULT_GLB_LIMITS;
      const res = validateGlbBinary(rawBytes, limits);
      if (!res.ok) {
        return res;
      }
      return {
        ok: true,
        payload: {
          body: rawBytes,
          contentType: "model/gltf-binary",
          ext: "glb",
          triangleCount: res.triangleCount,
          textureMaxDim: res.textureMaxDim,
          compressionCodec: res.compressionCodec,
        },
      };
    }

    case "VIDEO": {
      const res = await validateVideoHeader(
        rawBytes,
        row.mimeType,
        MEDIA_UPLOAD_LIMITS.VIDEO.maxBytes,
      );
      if (!res.ok) {
        return res;
      }
      return {
        ok: true,
        payload: {
          body: rawBytes,
          contentType: res.mimeType,
          ext: res.ext,
        },
      };
    }

    case "SEQUENCE_MANIFEST": {
      if (row.mimeType.trim().toLowerCase() !== "application/json") {
        return { ok: false, error: `Unsupported manifest MIME type: ${row.mimeType}` };
      }
      if (rawBytes.byteLength > MEDIA_UPLOAD_LIMITS.SEQUENCE_MANIFEST.maxBytes) {
        return {
          ok: false,
          error: `Sequence manifest exceeds maximum size of ${MEDIA_UPLOAD_LIMITS.SEQUENCE_MANIFEST.maxBytes} bytes`,
        };
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(UTF8_DECODER.decode(rawBytes));
      } catch {
        return { ok: false, error: "Invalid UTF-8 or malformed JSON in sequence manifest" };
      }

      const manifestResult = turntable360ManifestSchema.safeParse(parsedJson);
      if (!manifestResult.success) {
        return { ok: false, error: "Sequence manifest does not match turntable360 schema" };
      }

      const manifest = manifestResult.data;
      const uniqueFrameIds = Array.from(new Set(manifest.frameAssetIds));
      const readyFrames = await deps.prisma.mediaAsset.findMany({
        where: {
          id: { in: uniqueFrameIds },
          validationStatus: "READY",
          assetType: "IMAGE",
        },
        select: { id: true },
      });

      if (readyFrames.length !== uniqueFrameIds.length) {
        return {
          ok: false,
          error: "All sequence manifest frameAssetIds must reference READY IMAGE assets",
        };
      }

      const existingMeta = parseExistingMetadata(row.metadataJson);
      const mergedMeta = mediaAssetMetadataSchema.parse({
        ...existingMeta,
        turntable360: manifest,
        frameCount: manifest.frameAssetIds.length,
        fps: manifest.fps,
      });

      return {
        ok: true,
        payload: {
          body: Buffer.from(JSON.stringify(manifest), "utf8"),
          contentType: "application/json",
          ext: "json",
          metadataJson: mergedMeta,
        },
      };
    }

    default:
      return { ok: false, error: `Unsupported uploadable asset type: ${row.assetType}` };
  }
}

function getMaxBytesForAssetType(assetType: string): number | null {
  switch (assetType) {
    case "IMAGE":
      return MEDIA_UPLOAD_LIMITS.IMAGE.maxBytes;
    case "GLB_MODEL":
      return MEDIA_UPLOAD_LIMITS.GLB_MODEL.maxBytes;
    case "VIDEO":
      return MEDIA_UPLOAD_LIMITS.VIDEO.maxBytes;
    case "SEQUENCE_MANIFEST":
      return MEDIA_UPLOAD_LIMITS.SEQUENCE_MANIFEST.maxBytes;
    default:
      return null;
  }
}

/**
 * Quarantine media validator worker.
 *
 * Security invariants:
 * - Guards execution with a per-asset Redis NX lock released via Lua compare-and-delete.
 * - Reads strictly from `deps.privateBucket` using streaming byte caps (`getObjectBytesWithLimit`).
 * - Validates binary headers/structure before promoting to `deps.publicBucket` with immutable Cache-Control.
 * - Deletes the pending object from `deps.privateBucket` on completion, permanent failure, or final retry attempt;
 *   preserves pending object and rethrows on non-final transient errors without leaking raw error text to DB.
 * - Never holds a database transaction open across S3 network calls.
 */
export async function processMediaValidationJob(
  deps: MediaProcessorDeps,
  data: MediaValidationJobData,
  options: ProcessMediaValidationOptions = {},
): Promise<void> {
  const isFinalAttempt = options.isFinalAttempt ?? false;
  const validAssetId = uuidSchema.safeParse(data.mediaAssetId);
  const validProductId = uuidSchema.safeParse(data.productId);
  const validRole = productMediaRoleSchema.safeParse(data.role);

  if (!validAssetId.success || !validProductId.success || !validRole.success) {
    deps.logger.error(
      {
        mediaAssetId: data.mediaAssetId,
        productId: data.productId,
        role: data.role,
      },
      "Invalid media validation job payload",
    );
    if (validAssetId.success) {
      await rejectMediaAsset(
        deps.prisma,
        validAssetId.data,
        "Invalid media validation job payload",
      );
    }
    return;
  }

  const mediaAssetId = validAssetId.data;
  const productId = validProductId.data;
  const role = validRole.data;

  const lockKey = `media:validate:${mediaAssetId}`;
  const lockToken = randomUUID();
  const acquired = await deps.redis.set(
    lockKey,
    lockToken,
    "EX",
    MEDIA_VALIDATION_LOCK_TTL_SECONDS,
    "NX",
  );
  if (acquired !== "OK") {
    deps.logger.debug(
      { mediaAssetId },
      "MediaAsset validation already locked by another worker; skipping duplicate job",
    );
    return;
  }

  let pendingKeyToDelete: string | null = null;
  let shouldDeletePending = false;

  try {
    const row = await deps.prisma.mediaAsset.findUnique({
      where: { id: mediaAssetId },
    });

    if (!row) {
      deps.logger.warn({ mediaAssetId }, "MediaAsset row not found; skipping validation job");
      return;
    }

    if (row.validationStatus === "READY" || row.validationStatus === "REJECTED") {
      deps.logger.debug(
        { mediaAssetId, validationStatus: row.validationStatus },
        "MediaAsset already finalized; skipping validation job",
      );
      return;
    }

    if (row.validationStatus === "PENDING") {
      await deps.prisma.mediaAsset.updateMany({
        where: { id: row.id, validationStatus: "PENDING" },
        data: { validationStatus: "PROCESSING", validationError: null },
      });
    }

    const pendingKey = row.storageKey;
    if (!pendingKey.startsWith(PENDING_UPLOAD_PREFIX)) {
      deps.logger.error(
        { mediaAssetId, storageKey: pendingKey },
        "Refusing to process or delete non-quarantine storage key",
      );
      await rejectMediaAsset(deps.prisma, row.id, "Invalid quarantine storage key");
      return;
    }
    pendingKeyToDelete = pendingKey;

    const maxBytes = getMaxBytesForAssetType(row.assetType);
    if (maxBytes === null) {
      await rejectMediaAsset(
        deps.prisma,
        row.id,
        `Unsupported uploadable asset type: ${row.assetType}`,
      );
      shouldDeletePending = true;
      return;
    }

    let objectResult;
    try {
      objectResult = await deps.storage.getObjectBytesWithLimit({
        bucket: deps.privateBucket,
        key: pendingKey,
        maxBytes,
      });
    } catch (err) {
      if (isNoSuchKeyError(err)) {
        throw new QuarantineObjectMissingError();
      }
      throw err;
    }

    const validation = await validateMediaAssetPayload(deps, row, objectResult.body);
    if (!validation.ok) {
      await rejectMediaAsset(deps.prisma, row.id, validation.error);
      shouldDeletePending = true;
      deps.logger.info({ mediaAssetId, reason: validation.error }, "MediaAsset rejected");
      return;
    }

    const { payload } = validation;
    const checksumSha256 = sha256Hex(payload.body);
    const sha256Short = checksumSha256.slice(0, 12);
    const publicKey = `media/${productId}/${role}/${sha256Short}.${payload.ext}`;

    await deps.storage.putImmutableObject({
      bucket: deps.publicBucket,
      key: publicKey,
      body: payload.body,
      contentType: payload.contentType,
      cacheControl: DEFAULT_IMMUTABLE_CACHE_CONTROL,
    });

    const cdnUrl = deps.storage.getPublicUrl(publicKey);

    const updateData: Prisma.MediaAssetUpdateManyMutationInput = {
      storageKey: publicKey,
      cdnUrl,
      checksumSha256,
      mimeType: payload.contentType,
      sizeBytes: BigInt(payload.body.byteLength),
      validationStatus: "READY",
      validationError: null,
    };

    if (payload.width !== undefined) {
      updateData.width = payload.width;
    }
    if (payload.height !== undefined) {
      updateData.height = payload.height;
    }
    if (payload.dominantColor !== undefined) {
      updateData.dominantColor = payload.dominantColor;
    }
    if (payload.triangleCount !== undefined) {
      updateData.triangleCount = payload.triangleCount;
    }
    if (payload.textureMaxDim !== undefined) {
      updateData.textureMaxDim = payload.textureMaxDim;
    }
    if (payload.compressionCodec !== undefined) {
      updateData.compressionCodec = payload.compressionCodec;
    }
    if (payload.metadataJson !== undefined) {
      updateData.metadataJson = payload.metadataJson;
    }

    const updated = await deps.prisma.mediaAsset.updateMany({
      where: {
        id: row.id,
        validationStatus: { in: ["PENDING", "PROCESSING"] },
      },
      data: updateData,
    });

    shouldDeletePending = true;

    if (updated.count > 0) {
      deps.logger.info(
        { mediaAssetId, assetType: row.assetType, storageKey: publicKey },
        "MediaAsset validated and promoted",
      );
    } else {
      deps.logger.warn(
        { mediaAssetId, storageKey: publicKey },
        "MediaAsset status changed concurrently before promotion commit",
      );
    }
  } catch (err) {
    if (err instanceof StorageObjectTooLargeError) {
      await rejectMediaAsset(deps.prisma, mediaAssetId, err.message);
      shouldDeletePending = true;
      deps.logger.info({ mediaAssetId, reason: err.message }, "Oversized MediaAsset rejected");
      return;
    }
    if (err instanceof QuarantineObjectMissingError) {
      await rejectMediaAsset(deps.prisma, mediaAssetId, err.message);
      shouldDeletePending = true;
      deps.logger.info({ mediaAssetId }, err.message);
      return;
    }
    if (isUniqueConstraintError(err)) {
      const reason =
        "Duplicate media asset with identical content already exists for this product and role";
      await rejectMediaAsset(deps.prisma, mediaAssetId, reason);
      shouldDeletePending = true;
      deps.logger.info({ mediaAssetId }, reason);
      return;
    }

    deps.logger.error(
      { mediaAssetId, isFinalAttempt, err },
      "Unexpected error during media validation",
    );

    if (isFinalAttempt) {
      await rejectMediaAsset(deps.prisma, mediaAssetId, GENERIC_PROCESSING_ERROR);
      shouldDeletePending = true;
      return;
    }

    throw err;
  } finally {
    if (shouldDeletePending && pendingKeyToDelete) {
      try {
        await deps.storage.deleteObject({
          bucket: deps.privateBucket,
          key: pendingKeyToDelete,
        });
      } catch (err) {
        deps.logger.warn(
          { mediaAssetId, key: pendingKeyToDelete, err },
          "Failed to delete pending quarantine object from private bucket",
        );
      }
    }
    await releaseValidationLock(deps, lockKey, lockToken, mediaAssetId);
  }
}
