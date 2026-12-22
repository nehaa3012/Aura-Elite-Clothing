import { Queue, Worker } from "bullmq";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mediaAssetMetadataSchema } from "@aura/contracts";
import { createPrismaClient, type PrismaClient } from "@aura/db";
import { truncateAll } from "@aura/db/testing";
import { createLogger } from "@aura/logger";
import {
  QUEUE_NAMES,
  createWorkerRedisConnection,
  type MediaValidationJobData,
  type Redis,
} from "@aura/queue";
import {
  DEFAULT_IMMUTABLE_CACHE_CONTROL,
  StorageObjectTooLargeError,
  type StorageProvider,
} from "@aura/storage";
import { generateUuidV7 } from "@aura/utils";
import { cleanupStalePendingMedia } from "../src/media/cleanup.js";
import { processMediaValidationJob } from "../src/media/processor.js";

const PRIVATE_BUCKET = "aura-private-test";
const PUBLIC_BUCKET = "aura-public-test";
const PUBLIC_BASE_URL = "https://cdn.auraelite.test";
const silentLogger = createLogger({ service: "worker-media-test", env: "test", level: "silent" });

interface StoredObject {
  body: Buffer;
  contentType: string;
  cacheControl?: string;
}

class InMemoryStorageProvider implements StorageProvider {
  public readonly objects = new Map<string, StoredObject>();
  public readonly deleteCalls: Array<{ bucket: string; key: string }> = [];

  private compositeKey(bucket: string, key: string): string {
    return `${bucket}::${key}`;
  }

  public seed(bucket: string, key: string, body: Buffer, contentType: string): void {
    this.objects.set(this.compositeKey(bucket, key), { body, contentType });
  }

  public has(bucket: string, key: string): boolean {
    return this.objects.has(this.compositeKey(bucket, key));
  }

  public get(bucket: string, key: string): StoredObject | undefined {
    return this.objects.get(this.compositeKey(bucket, key));
  }

  public async createPresignedPut() {
    return {
      url: "https://upload.auraelite.test/put",
      method: "PUT" as const,
      headers: { "Content-Type": "application/octet-stream", "Content-Length": "1" },
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    };
  }

  public async getObjectBytesWithLimit(input: { bucket: string; key: string; maxBytes: number }) {
    const obj = this.objects.get(this.compositeKey(input.bucket, input.key));
    if (!obj) {
      throw new Error(`Object not found: ${input.key}`);
    }
    if (obj.body.byteLength > input.maxBytes) {
      throw new StorageObjectTooLargeError(input.maxBytes, obj.body.byteLength);
    }
    return {
      body: obj.body,
      contentType: obj.contentType,
      contentLength: obj.body.byteLength,
      etag: '"etag-mem"',
    };
  }

  public async putImmutableObject(input: {
    bucket: string;
    key: string;
    body: Buffer | Uint8Array;
    contentType: string;
    cacheControl?: string;
  }): Promise<void> {
    this.objects.set(this.compositeKey(input.bucket, input.key), {
      body: Buffer.from(input.body),
      contentType: input.contentType,
      cacheControl: input.cacheControl ?? DEFAULT_IMMUTABLE_CACHE_CONTROL,
    });
  }

  public async deleteObject(input: { bucket: string; key: string }): Promise<void> {
    this.deleteCalls.push(input);
    this.objects.delete(this.compositeKey(input.bucket, input.key));
  }

  public getPublicUrl(key: string): string {
    return `${PUBLIC_BASE_URL}/${key.replace(/^\/+/, "")}`;
  }
}

function buildMinimalGlb(gltf: Record<string, unknown>): Buffer {
  const rawJson = Buffer.from(JSON.stringify(gltf), "utf8");
  const pad = (4 - (rawJson.byteLength % 4)) % 4;
  const jsonBytes = pad > 0 ? Buffer.concat([rawJson, Buffer.alloc(pad, 0x20)]) : rawJson;
  const total = 12 + 8 + jsonBytes.byteLength;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);

  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(jsonBytes.byteLength, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);

  return Buffer.concat([header, chunkHeader, jsonBytes]);
}

async function viWaitUntil(predicate: () => Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("Timed out waiting for condition");
}

describe("media validation processor and cleanup (Postgres + Redis)", () => {
  let prisma: PrismaClient;
  let redis: Redis;
  let queue: Queue<MediaValidationJobData>;
  let storage: InMemoryStorageProvider;

  beforeAll(async () => {
    const testDbUrl = process.env["TEST_DATABASE_URL"];
    const testRedisUrl = process.env["TEST_REDIS_URL"];
    if (!testDbUrl || !testRedisUrl) {
      throw new Error("Worker test DB/Redis env missing");
    }
    prisma = createPrismaClient(testDbUrl);
    redis = createWorkerRedisConnection(testRedisUrl);
    await redis.ping();
    queue = new Queue<MediaValidationJobData>(QUEUE_NAMES.IMAGE_PROCESSING, { connection: redis });
  });

  beforeEach(async () => {
    await truncateAll(prisma);
    await redis.flushdb();
    storage = new InMemoryStorageProvider();
  });

  afterAll(async () => {
    await Promise.allSettled([queue.close(), prisma.$disconnect(), redis.quit()]);
  });

  it("promotes a valid JPEG from private to public bucket, strips EXIF, and deletes pending object via BullMQ", async () => {
    const productId = generateUuidV7();
    const mediaAssetId = generateUuidV7();
    const pendingKey = `uploads/pending/${mediaAssetId}.jpg`;

    const jpegWithExif = await sharp({
      create: { width: 48, height: 64, channels: 3, background: { r: 22, g: 48, b: 84 } },
    })
      .jpeg({ quality: 92 })
      .withExif({ IFD0: { Artist: "Camera Owner" } })
      .toBuffer();

    storage.seed(PRIVATE_BUCKET, pendingKey, jpegWithExif, "image/jpeg");

    await prisma.mediaAsset.create({
      data: {
        id: mediaAssetId,
        storageKey: pendingKey,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: BigInt(jpegWithExif.byteLength),
        validationStatus: "PENDING",
      },
    });

    await queue.add("validate-media", {
      mediaAssetId,
      productId,
      role: "GALLERY_PRIMARY",
    });

    const worker = new Worker<MediaValidationJobData>(
      QUEUE_NAMES.IMAGE_PROCESSING,
      async (job) => {
        const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        await processMediaValidationJob(
          {
            prisma,
            storage,
            redis,
            logger: silentLogger,
            publicBucket: PUBLIC_BUCKET,
            privateBucket: PRIVATE_BUCKET,
          },
          job.data,
          { isFinalAttempt },
        );
      },
      { connection: redis, concurrency: 1 },
    );

    try {
      await viWaitUntil(async () => {
        const row = await prisma.mediaAsset.findUnique({ where: { id: mediaAssetId } });
        return row?.validationStatus === "READY";
      });
    } finally {
      await worker.close();
    }

    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaAssetId } });
    expect(row.validationStatus).toBe("READY");
    expect(row.storageKey).toMatch(
      new RegExp(`^media/${productId}/GALLERY_PRIMARY/[0-9a-f]{12}\\.jpg$`),
    );
    expect(row.cdnUrl).toBe(`${PUBLIC_BASE_URL}/${row.storageKey}`);
    expect(row.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row.width).toBe(48);
    expect(row.height).toBe(64);
    expect(row.dominantColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(row.validationError).toBeNull();

    // Pending object deleted from private bucket
    expect(storage.has(PRIVATE_BUCKET, pendingKey)).toBe(false);

    // Promoted object stored in public bucket with immutable Cache-Control & EXIF stripped
    const promoted = storage.get(PUBLIC_BUCKET, row.storageKey);
    expect(promoted).toBeDefined();
    expect(promoted?.cacheControl).toBe(DEFAULT_IMMUTABLE_CACHE_CONTROL);
    const promotedMeta = await sharp(promoted!.body).metadata();
    expect(promotedMeta.exif).toBeUndefined();
  });

  it("rejects spoofed HTML upload, keeps public bucket empty, and deletes private pending object", async () => {
    const productId = generateUuidV7();
    const mediaAssetId = generateUuidV7();
    const pendingKey = `uploads/pending/${mediaAssetId}.jpg`;

    storage.seed(
      PRIVATE_BUCKET,
      pendingKey,
      Buffer.from("<html><script>alert(1)</script></html>"),
      "image/jpeg",
    );

    await prisma.mediaAsset.create({
      data: {
        id: mediaAssetId,
        storageKey: pendingKey,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 38n,
        validationStatus: "PENDING",
      },
    });

    await processMediaValidationJob(
      {
        prisma,
        storage,
        redis,
        logger: silentLogger,
        publicBucket: PUBLIC_BUCKET,
        privateBucket: PRIVATE_BUCKET,
      },
      { mediaAssetId, productId, role: "GALLERY_PRIMARY" },
    );

    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaAssetId } });
    expect(row.validationStatus).toBe("REJECTED");
    expect(row.validationError).toBeTruthy();
    expect(row.cdnUrl).toBeNull();
    expect(storage.has(PRIVATE_BUCKET, pendingKey)).toBe(false);
    expect(storage.objects.size).toBe(0);
  });

  it("promotes a valid GLB_MODEL and records triangleCount and compressionCodec", async () => {
    const productId = generateUuidV7();
    const mediaAssetId = generateUuidV7();
    const pendingKey = `uploads/pending/${mediaAssetId}.glb`;
    const glb = buildMinimalGlb({
      asset: { version: "2.0" },
      extensionsUsed: ["KHR_materials_sheen", "KHR_draco_mesh_compression"],
      accessors: [{ count: 300 }],
      meshes: [{ primitives: [{ mode: 4, indices: 0 }] }],
    });

    storage.seed(PRIVATE_BUCKET, pendingKey, glb, "model/gltf-binary");

    await prisma.mediaAsset.create({
      data: {
        id: mediaAssetId,
        storageKey: pendingKey,
        assetType: "GLB_MODEL",
        mimeType: "model/gltf-binary",
        sizeBytes: BigInt(glb.byteLength),
        lodTier: "MOBILE",
        validationStatus: "PENDING",
      },
    });

    await processMediaValidationJob(
      {
        prisma,
        storage,
        redis,
        logger: silentLogger,
        publicBucket: PUBLIC_BUCKET,
        privateBucket: PRIVATE_BUCKET,
      },
      { mediaAssetId, productId, role: "HERO_3D" },
    );

    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaAssetId } });
    expect(row.validationStatus).toBe("READY");
    expect(row.storageKey).toMatch(new RegExp(`^media/${productId}/HERO_3D/[0-9a-f]{12}\\.glb$`));
    expect(row.triangleCount).toBe(100);
    expect(row.compressionCodec).toBe("draco");
    expect(storage.has(PRIVATE_BUCKET, pendingKey)).toBe(false);
    expect(storage.has(PUBLIC_BUCKET, row.storageKey)).toBe(true);
  });

  it("validates SEQUENCE_MANIFEST frameAssetIds against READY IMAGE assets and preserves strict metadata schema", async () => {
    const productId = generateUuidV7();
    const frameIds: string[] = [];

    for (let i = 0; i < 12; i += 1) {
      const id = generateUuidV7();
      frameIds.push(id);
      await prisma.mediaAsset.create({
        data: {
          id,
          storageKey: `media/${productId}/TURNTABLE_360/frame-${i}.webp`,
          cdnUrl: `${PUBLIC_BASE_URL}/media/${productId}/TURNTABLE_360/frame-${i}.webp`,
          checksumSha256: "a".repeat(64),
          assetType: "IMAGE",
          mimeType: "image/webp",
          sizeBytes: 1024n,
          validationStatus: "READY",
        },
      });
    }

    const okManifestId = generateUuidV7();
    const okKey = `uploads/pending/${okManifestId}.json`;
    const manifestJson = Buffer.from(JSON.stringify({ frameAssetIds: frameIds, fps: 18 }), "utf8");
    storage.seed(PRIVATE_BUCKET, okKey, manifestJson, "application/json");
    await prisma.mediaAsset.create({
      data: {
        id: okManifestId,
        storageKey: okKey,
        assetType: "SEQUENCE_MANIFEST",
        mimeType: "application/json",
        sizeBytes: BigInt(manifestJson.byteLength),
        metadataJson: { isTemporaryPlaceholder: false },
        validationStatus: "PENDING",
      },
    });

    await processMediaValidationJob(
      {
        prisma,
        storage,
        redis,
        logger: silentLogger,
        publicBucket: PUBLIC_BUCKET,
        privateBucket: PRIVATE_BUCKET,
      },
      { mediaAssetId: okManifestId, productId, role: "TURNTABLE_360" },
    );

    const okRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: okManifestId } });
    expect(okRow.validationStatus).toBe("READY");
    expect(okRow.storageKey).toMatch(
      new RegExp(`^media/${productId}/TURNTABLE_360/[0-9a-f]{12}\\.json$`),
    );
    const parsedMeta = mediaAssetMetadataSchema.safeParse(okRow.metadataJson);
    expect(parsedMeta.success).toBe(true);
    expect(storage.has(PRIVATE_BUCKET, okKey)).toBe(false);

    // Reject manifest referencing a non-READY frame
    const badFrameId = generateUuidV7();
    await prisma.mediaAsset.create({
      data: {
        id: badFrameId,
        storageKey: `uploads/pending/${badFrameId}.webp`,
        assetType: "IMAGE",
        mimeType: "image/webp",
        sizeBytes: 1024n,
        validationStatus: "PENDING",
      },
    });
    const badManifestId = generateUuidV7();
    const badKey = `uploads/pending/${badManifestId}.json`;
    const badJson = Buffer.from(
      JSON.stringify({ frameAssetIds: [...frameIds.slice(0, 11), badFrameId], fps: 16 }),
      "utf8",
    );
    storage.seed(PRIVATE_BUCKET, badKey, badJson, "application/json");
    await prisma.mediaAsset.create({
      data: {
        id: badManifestId,
        storageKey: badKey,
        assetType: "SEQUENCE_MANIFEST",
        mimeType: "application/json",
        sizeBytes: BigInt(badJson.byteLength),
        validationStatus: "PENDING",
      },
    });

    await processMediaValidationJob(
      {
        prisma,
        storage,
        redis,
        logger: silentLogger,
        publicBucket: PUBLIC_BUCKET,
        privateBucket: PRIVATE_BUCKET,
      },
      { mediaAssetId: badManifestId, productId, role: "TURNTABLE_360" },
    );

    const badRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: badManifestId } });
    expect(badRow.validationStatus).toBe("REJECTED");
    expect(storage.has(PRIVATE_BUCKET, badKey)).toBe(false);
  });

  it("cleanupStalePendingMedia deletes strictly from private bucket and marks old PENDING/PROCESSING rows REJECTED without touching READY objects", async () => {
    const productId = generateUuidV7();
    const oldPendingId = generateUuidV7();
    const oldProcessingId = generateUuidV7();
    const freshPendingId = generateUuidV7();
    const oldReadyId = generateUuidV7();
    const oldUnsafeKeyId = generateUuidV7();

    const oldPendingKey = `uploads/pending/${oldPendingId}.jpg`;
    const oldProcessingKey = `uploads/pending/${oldProcessingId}.glb`;
    const freshPendingKey = `uploads/pending/${freshPendingId}.jpg`;
    const readyPublicKey = `media/${productId}/GALLERY_PRIMARY/111111111111.jpg`;
    const unsafeKey = `media/${productId}/GALLERY_PRIMARY/222222222222.jpg`;

    storage.seed(PRIVATE_BUCKET, oldPendingKey, Buffer.from("a"), "image/jpeg");
    storage.seed(PRIVATE_BUCKET, oldProcessingKey, Buffer.from("b"), "model/gltf-binary");
    storage.seed(PRIVATE_BUCKET, freshPendingKey, Buffer.from("c"), "image/jpeg");
    storage.seed(PUBLIC_BUCKET, readyPublicKey, Buffer.from("ready"), "image/jpeg");
    storage.seed(PUBLIC_BUCKET, unsafeKey, Buffer.from("protected"), "image/jpeg");

    const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

    await prisma.mediaAsset.createMany({
      data: [
        {
          id: oldPendingId,
          storageKey: oldPendingKey,
          assetType: "IMAGE",
          mimeType: "image/jpeg",
          sizeBytes: 1n,
          validationStatus: "PENDING",
        },
        {
          id: oldProcessingId,
          storageKey: oldProcessingKey,
          assetType: "GLB_MODEL",
          mimeType: "model/gltf-binary",
          sizeBytes: 1n,
          validationStatus: "PROCESSING",
        },
        {
          id: freshPendingId,
          storageKey: freshPendingKey,
          assetType: "IMAGE",
          mimeType: "image/jpeg",
          sizeBytes: 1n,
          validationStatus: "PENDING",
        },
        {
          id: oldReadyId,
          storageKey: readyPublicKey,
          cdnUrl: `${PUBLIC_BASE_URL}/${readyPublicKey}`,
          checksumSha256: "b".repeat(64),
          assetType: "IMAGE",
          mimeType: "image/jpeg",
          sizeBytes: 5n,
          validationStatus: "READY",
        },
        {
          id: oldUnsafeKeyId,
          storageKey: unsafeKey,
          assetType: "IMAGE",
          mimeType: "image/jpeg",
          sizeBytes: 9n,
          validationStatus: "PENDING",
        },
      ],
    });

    await prisma.$executeRaw`
      UPDATE "media_assets"
      SET "updated_at" = ${twentyFiveHoursAgo}
      WHERE "id" IN (${oldPendingId}::uuid, ${oldProcessingId}::uuid, ${oldReadyId}::uuid, ${oldUnsafeKeyId}::uuid)
    `;
    await prisma.$executeRaw`
      UPDATE "media_assets"
      SET "updated_at" = ${oneHourAgo}
      WHERE "id" = ${freshPendingId}::uuid
    `;

    const summary = await cleanupStalePendingMedia({
      prisma,
      storage,
      logger: silentLogger,
      privateBucket: PRIVATE_BUCKET,
    });

    expect(summary).toEqual({
      scanned: 3,
      cleaned: 2,
      skippedUnsafeKey: 1,
      failed: 0,
    });

    // Every S3 delete call targeted strictly PRIVATE_BUCKET and uploads/pending/*
    expect(storage.deleteCalls).toHaveLength(2);
    for (const call of storage.deleteCalls) {
      expect(call.bucket).toBe(PRIVATE_BUCKET);
      expect(call.key.startsWith("uploads/pending/")).toBe(true);
    }

    expect(storage.has(PRIVATE_BUCKET, oldPendingKey)).toBe(false);
    expect(storage.has(PRIVATE_BUCKET, oldProcessingKey)).toBe(false);
    expect(storage.has(PRIVATE_BUCKET, freshPendingKey)).toBe(true);
    expect(storage.has(PUBLIC_BUCKET, readyPublicKey)).toBe(true);
    expect(storage.has(PUBLIC_BUCKET, unsafeKey)).toBe(true);

    const oldPendingRow = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: oldPendingId },
    });
    const oldProcessingRow = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: oldProcessingId },
    });
    const freshRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: freshPendingId } });
    const readyRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: oldReadyId } });
    const unsafeRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: oldUnsafeKeyId } });

    expect(oldPendingRow.validationStatus).toBe("REJECTED");
    expect(oldPendingRow.validationError).toBe("Upload expired before validation");
    expect(oldProcessingRow.validationStatus).toBe("REJECTED");
    expect(freshRow.validationStatus).toBe("PENDING");
    expect(readyRow.validationStatus).toBe("READY");
    expect(unsafeRow.validationStatus).toBe("REJECTED");
  });

  it("uses a per-asset Redis lock so concurrent duplicate jobs never clobber a PROCESSING asset", async () => {
    const productId = generateUuidV7();
    const mediaAssetId = generateUuidV7();
    const pendingKey = `uploads/pending/${mediaAssetId}.png`;

    const png = await sharp({
      create: { width: 24, height: 24, channels: 3, background: { r: 60, g: 120, b: 180 } },
    })
      .png()
      .toBuffer();
    storage.seed(PRIVATE_BUCKET, pendingKey, png, "image/png");

    // Pre-transitioned to PROCESSING by API (Task 6 contract)
    await prisma.mediaAsset.create({
      data: {
        id: mediaAssetId,
        storageKey: pendingKey,
        assetType: "IMAGE",
        mimeType: "image/png",
        sizeBytes: BigInt(png.byteLength),
        validationStatus: "PROCESSING",
      },
    });

    let getCalls = 0;
    let putCalls = 0;
    const slowStorage: StorageProvider = {
      createPresignedPut: (input) => storage.createPresignedPut(input),
      async getObjectBytesWithLimit(input) {
        getCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 120));
        return storage.getObjectBytesWithLimit(input);
      },
      async putImmutableObject(input) {
        putCalls += 1;
        return storage.putImmutableObject(input);
      },
      deleteObject: (input) => storage.deleteObject(input),
      getPublicUrl: (key) => storage.getPublicUrl(key),
    };

    const deps = {
      prisma,
      storage: slowStorage,
      redis,
      logger: silentLogger,
      publicBucket: PUBLIC_BUCKET,
      privateBucket: PRIVATE_BUCKET,
    };

    await Promise.all([
      processMediaValidationJob(deps, { mediaAssetId, productId, role: "GALLERY_PRIMARY" }),
      processMediaValidationJob(deps, { mediaAssetId, productId, role: "GALLERY_PRIMARY" }),
    ]);

    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaAssetId } });
    expect(row.validationStatus).toBe("READY");
    expect(row.validationError).toBeNull();
    expect(getCalls).toBe(1);
    expect(putCalls).toBe(1);
    expect(storage.deleteCalls).toHaveLength(1);
    expect(storage.has(PRIVATE_BUCKET, pendingKey)).toBe(false);
    expect(await redis.get(`media:validate:${mediaAssetId}`)).toBeNull();
  });

  it("marks StorageObjectTooLargeError and NoSuchKey as permanent REJECTED and cleans up pendingKey", async () => {
    const productId = generateUuidV7();
    const oversizedId = generateUuidV7();
    const oversizedKey = `uploads/pending/${oversizedId}.jpg`;

    storage.seed(PRIVATE_BUCKET, oversizedKey, Buffer.from("tiny"), "image/jpeg");
    await prisma.mediaAsset.create({
      data: {
        id: oversizedId,
        storageKey: oversizedKey,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 4n,
        validationStatus: "PROCESSING",
      },
    });

    const oversizedStorage: StorageProvider = {
      createPresignedPut: (input) => storage.createPresignedPut(input),
      async getObjectBytesWithLimit(input) {
        throw new StorageObjectTooLargeError(input.maxBytes, input.maxBytes + 1024);
      },
      putImmutableObject: (input) => storage.putImmutableObject(input),
      deleteObject: (input) => storage.deleteObject(input),
      getPublicUrl: (key) => storage.getPublicUrl(key),
    };

    await processMediaValidationJob(
      {
        prisma,
        storage: oversizedStorage,
        redis,
        logger: silentLogger,
        publicBucket: PUBLIC_BUCKET,
        privateBucket: PRIVATE_BUCKET,
      },
      { mediaAssetId: oversizedId, productId, role: "GALLERY_PRIMARY" },
    );

    const oversizedRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: oversizedId } });
    expect(oversizedRow.validationStatus).toBe("REJECTED");
    expect(oversizedRow.validationError).toContain("exceeds maximum allowed size");
    expect(storage.has(PRIVATE_BUCKET, oversizedKey)).toBe(false);

    const missingId = generateUuidV7();
    const missingKey = `uploads/pending/${missingId}.jpg`;
    await prisma.mediaAsset.create({
      data: {
        id: missingId,
        storageKey: missingKey,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 100n,
        validationStatus: "PROCESSING",
      },
    });

    const missingStorage: StorageProvider = {
      createPresignedPut: (input) => storage.createPresignedPut(input),
      async getObjectBytesWithLimit() {
        const err = new Error("The specified key does not exist.");
        err.name = "NoSuchKey";
        throw err;
      },
      putImmutableObject: (input) => storage.putImmutableObject(input),
      deleteObject: (input) => storage.deleteObject(input),
      getPublicUrl: (key) => storage.getPublicUrl(key),
    };

    await processMediaValidationJob(
      {
        prisma,
        storage: missingStorage,
        redis,
        logger: silentLogger,
        publicBucket: PUBLIC_BUCKET,
        privateBucket: PRIVATE_BUCKET,
      },
      { mediaAssetId: missingId, productId, role: "GALLERY_PRIMARY" },
    );

    const missingRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: missingId } });
    expect(missingRow.validationStatus).toBe("REJECTED");
    expect(missingRow.validationError).toBe(
      "Uploaded media object was not found in quarantine storage",
    );
    expect(storage.deleteCalls.some((c) => c.key === missingKey)).toBe(true);
  });

  it("rethrows transient S3 errors without leaking raw text or deleting pendingKey, and finalizes generically on final attempt", async () => {
    const productId = generateUuidV7();
    const mediaAssetId = generateUuidV7();
    const pendingKey = `uploads/pending/${mediaAssetId}.jpg`;
    const secretErrorMessage = "S3 503 at http://internal-minio:9000/?token=super-secret";

    storage.seed(PRIVATE_BUCKET, pendingKey, Buffer.from("pending-bytes"), "image/jpeg");
    await prisma.mediaAsset.create({
      data: {
        id: mediaAssetId,
        storageKey: pendingKey,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 13n,
        validationStatus: "PROCESSING",
      },
    });

    const failingStorage: StorageProvider = {
      createPresignedPut: (input) => storage.createPresignedPut(input),
      async getObjectBytesWithLimit() {
        throw new Error(secretErrorMessage);
      },
      putImmutableObject: (input) => storage.putImmutableObject(input),
      deleteObject: (input) => storage.deleteObject(input),
      getPublicUrl: (key) => storage.getPublicUrl(key),
    };

    const deps = {
      prisma,
      storage: failingStorage,
      redis,
      logger: silentLogger,
      publicBucket: PUBLIC_BUCKET,
      privateBucket: PRIVATE_BUCKET,
    };

    // Non-final attempt: rethrows, preserves pendingKey, keeps PROCESSING, releases lock
    await expect(
      processMediaValidationJob(
        deps,
        { mediaAssetId, productId, role: "GALLERY_PRIMARY" },
        { isFinalAttempt: false },
      ),
    ).rejects.toThrow(secretErrorMessage);

    let row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaAssetId } });
    expect(row.validationStatus).toBe("PROCESSING");
    expect(row.validationError).toBeNull();
    expect(storage.has(PRIVATE_BUCKET, pendingKey)).toBe(true);
    expect(storage.deleteCalls).toHaveLength(0);
    expect(await redis.get(`media:validate:${mediaAssetId}`)).toBeNull();

    // Final attempt: marks REJECTED with generic safe message (no leaked internals) and deletes pendingKey
    await processMediaValidationJob(
      deps,
      { mediaAssetId, productId, role: "GALLERY_PRIMARY" },
      { isFinalAttempt: true },
    );

    row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaAssetId } });
    expect(row.validationStatus).toBe("REJECTED");
    expect(row.validationError).toBe(
      "Media validation failed due to a storage or processing error",
    );
    expect(row.validationError).not.toContain("internal-minio");
    expect(row.validationError).not.toContain("super-secret");
    expect(storage.has(PRIVATE_BUCKET, pendingKey)).toBe(false);
    expect(storage.deleteCalls).toHaveLength(1);
    expect(await redis.get(`media:validate:${mediaAssetId}`)).toBeNull();
  });

  it("treats NoSuchBucket (HTTP 404) and putImmutableObject NoSuchKey as transient without deleting pendingKey", async () => {
    const productId = generateUuidV7();
    const bucketErrId = generateUuidV7();
    const bucketErrKey = `uploads/pending/${bucketErrId}.jpg`;
    storage.seed(PRIVATE_BUCKET, bucketErrKey, Buffer.from("bytes"), "image/jpeg");
    await prisma.mediaAsset.create({
      data: {
        id: bucketErrId,
        storageKey: bucketErrKey,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 5n,
        validationStatus: "PROCESSING",
      },
    });

    const noSuchBucketStorage: StorageProvider = {
      createPresignedPut: (input) => storage.createPresignedPut(input),
      async getObjectBytesWithLimit() {
        const err = Object.assign(new Error("The specified bucket does not exist"), {
          name: "NoSuchBucket",
          Code: "NoSuchBucket",
          $metadata: { httpStatusCode: 404 },
        });
        throw err;
      },
      putImmutableObject: (input) => storage.putImmutableObject(input),
      deleteObject: (input) => storage.deleteObject(input),
      getPublicUrl: (key) => storage.getPublicUrl(key),
    };

    await expect(
      processMediaValidationJob(
        {
          prisma,
          storage: noSuchBucketStorage,
          redis,
          logger: silentLogger,
          publicBucket: PUBLIC_BUCKET,
          privateBucket: PRIVATE_BUCKET,
        },
        { mediaAssetId: bucketErrId, productId, role: "GALLERY_PRIMARY" },
        { isFinalAttempt: false },
      ),
    ).rejects.toThrow("The specified bucket does not exist");

    const bucketRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: bucketErrId } });
    expect(bucketRow.validationStatus).toBe("PROCESSING");
    expect(bucketRow.validationError).toBeNull();
    expect(storage.has(PRIVATE_BUCKET, bucketErrKey)).toBe(true);
    expect(storage.deleteCalls).toHaveLength(0);

    // NoSuchKey thrown during putImmutableObject (not getObjectBytesWithLimit) must also be transient
    const putErrId = generateUuidV7();
    const putErrKey = `uploads/pending/${putErrId}.png`;
    const png = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer();
    storage.seed(PRIVATE_BUCKET, putErrKey, png, "image/png");
    await prisma.mediaAsset.create({
      data: {
        id: putErrId,
        storageKey: putErrKey,
        assetType: "IMAGE",
        mimeType: "image/png",
        sizeBytes: BigInt(png.byteLength),
        validationStatus: "PROCESSING",
      },
    });

    const putNoSuchKeyStorage: StorageProvider = {
      createPresignedPut: (input) => storage.createPresignedPut(input),
      getObjectBytesWithLimit: (input) => storage.getObjectBytesWithLimit(input),
      async putImmutableObject() {
        const err = new Error("Unexpected NoSuchKey on public bucket write");
        err.name = "NoSuchKey";
        throw err;
      },
      deleteObject: (input) => storage.deleteObject(input),
      getPublicUrl: (key) => storage.getPublicUrl(key),
    };

    await expect(
      processMediaValidationJob(
        {
          prisma,
          storage: putNoSuchKeyStorage,
          redis,
          logger: silentLogger,
          publicBucket: PUBLIC_BUCKET,
          privateBucket: PRIVATE_BUCKET,
        },
        { mediaAssetId: putErrId, productId, role: "GALLERY_PRIMARY" },
        { isFinalAttempt: false },
      ),
    ).rejects.toThrow("Unexpected NoSuchKey on public bucket write");

    const putRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: putErrId } });
    expect(putRow.validationStatus).toBe("PROCESSING");
    expect(putRow.validationError).toBeNull();
    expect(storage.has(PRIVATE_BUCKET, putErrKey)).toBe(true);
    expect(storage.deleteCalls).toHaveLength(0);
  });

  it("does not delete pendingKey if persisting REJECTED throws a DB error", async () => {
    const productId = generateUuidV7();
    const mediaAssetId = generateUuidV7();
    const pendingKey = `uploads/pending/${mediaAssetId}.jpg`;

    storage.seed(PRIVATE_BUCKET, pendingKey, Buffer.from("<html>bad</html>"), "image/jpeg");
    await prisma.mediaAsset.create({
      data: {
        id: mediaAssetId,
        storageKey: pendingKey,
        assetType: "IMAGE",
        mimeType: "image/jpeg",
        sizeBytes: 16n,
        validationStatus: "PROCESSING",
      },
    });

    const failingPrisma = {
      mediaAsset: {
        findUnique: (args: Parameters<PrismaClient["mediaAsset"]["findUnique"]>[0]) =>
          prisma.mediaAsset.findUnique(args),
        updateMany: async () => {
          throw new Error("DB connection reset");
        },
      },
    } as unknown as PrismaClient;

    await expect(
      processMediaValidationJob(
        {
          prisma: failingPrisma,
          storage,
          redis,
          logger: silentLogger,
          publicBucket: PUBLIC_BUCKET,
          privateBucket: PRIVATE_BUCKET,
        },
        { mediaAssetId, productId, role: "GALLERY_PRIMARY" },
      ),
    ).rejects.toThrow("DB connection reset");

    expect(storage.has(PRIVATE_BUCKET, pendingKey)).toBe(true);
    expect(storage.deleteCalls).toHaveLength(0);
    expect(await redis.get(`media:validate:${mediaAssetId}`)).toBeNull();
  });
});
