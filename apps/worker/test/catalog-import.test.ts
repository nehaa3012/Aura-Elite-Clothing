import { Queue, Worker } from "bullmq";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { importJobErrorSchema } from "@aura/contracts";
import { createPrismaClient, type PrismaClient } from "@aura/db";
import { truncateAll } from "@aura/db/testing";
import { createLogger } from "@aura/logger";
import {
  QUEUE_NAMES,
  createWorkerRedisConnection,
  type CatalogImportJobData,
  type Redis,
} from "@aura/queue";
import {
  DEFAULT_IMMUTABLE_CACHE_CONTROL,
  StorageObjectTooLargeError,
  type StorageProvider,
} from "@aura/storage";
import { generateUuidV7 } from "@aura/utils";
import { MAX_CATALOG_CSV_BYTES, processCatalogImportJob } from "../src/catalog/import-processor.js";

const PRIVATE_BUCKET = "aura-private-test";
const silentLogger = createLogger({
  service: "worker-catalog-import-test",
  env: "test",
  level: "silent",
});

class InMemoryStorageProvider implements StorageProvider {
  public readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  public readonly getCalls: Array<{ bucket: string; key: string }> = [];
  public readonly deleteCalls: Array<{ bucket: string; key: string }> = [];
  public getError: Error | null = null;

  private compositeKey(bucket: string, key: string): string {
    return `${bucket}::${key}`;
  }

  public seed(
    bucket: string,
    key: string,
    content: string | Buffer,
    contentType = "text/csv",
  ): void {
    this.objects.set(this.compositeKey(bucket, key), {
      body: Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8"),
      contentType,
    });
  }

  public has(bucket: string, key: string): boolean {
    return this.objects.has(this.compositeKey(bucket, key));
  }

  public async createPresignedPut() {
    return {
      url: "https://upload.auraelite.test/put",
      method: "PUT" as const,
      headers: { "Content-Type": "text/csv", "Content-Length": "1" },
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    };
  }

  public async getObjectBytesWithLimit(input: { bucket: string; key: string; maxBytes: number }) {
    this.getCalls.push({ bucket: input.bucket, key: input.key });
    if (this.getError) {
      throw this.getError;
    }
    const obj = this.objects.get(this.compositeKey(input.bucket, input.key));
    if (!obj) {
      const err = new Error("NoSuchKey");
      err.name = "NoSuchKey";
      throw err;
    }
    if (obj.body.byteLength > input.maxBytes) {
      throw new StorageObjectTooLargeError(input.maxBytes, obj.body.byteLength);
    }
    return {
      body: obj.body,
      contentType: obj.contentType,
      contentLength: obj.body.byteLength,
      etag: '"etag-csv"',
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
      contentType: input.contentType || DEFAULT_IMMUTABLE_CACHE_CONTROL,
    });
  }

  public async deleteObject(input: { bucket: string; key: string }): Promise<void> {
    this.deleteCalls.push(input);
    this.objects.delete(this.compositeKey(input.bucket, input.key));
  }

  public getPublicUrl(key: string): string {
    return `https://cdn.auraelite.test/${key}`;
  }
}

const CSV_HEADER =
  "productSlug,title,categorySlug,sku,mrpPaise,sellingPricePaise,weightGrams,hsnCode,genericName,manufacturerDetails,netQuantity,initialStock,colorName,colorHex,sizeLabel";

describe("catalog CSV import worker", () => {
  let prisma: PrismaClient;
  let redis: Redis;
  let storage: InMemoryStorageProvider;
  let staffId: string;
  let warehouseId: string;

  beforeAll(async () => {
    const dbUrl = process.env["TEST_DATABASE_URL"];
    const redisUrl = process.env["TEST_REDIS_URL"];
    if (!dbUrl || !redisUrl) {
      throw new Error("TEST_DATABASE_URL / TEST_REDIS_URL missing");
    }
    prisma = createPrismaClient(dbUrl);
    redis = createWorkerRedisConnection(redisUrl);
    await redis.ping();
  });

  afterAll(async () => {
    await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
  });

  beforeEach(async () => {
    await truncateAll(prisma);
    await redis.flushdb();
    storage = new InMemoryStorageProvider();

    staffId = generateUuidV7();
    await prisma.staffUser.create({
      data: {
        id: staffId,
        name: "Importer Admin",
        email: "importer@auraelite.test",
        twoFactorEnabled: true,
      },
    });

    warehouseId = generateUuidV7();
    await prisma.warehouse.create({
      data: {
        id: warehouseId,
        code: "BLR-01",
        name: "Bengaluru Warehouse",
        stateCode: "KA",
        postalCode: "560001",
        addressJson: { city: "Bengaluru" },
        isDefault: true,
        isActive: true,
      },
    });

    await prisma.category.create({
      data: {
        id: generateUuidV7(),
        name: "Outerwear",
        slug: "outerwear",
        sortOrder: 1,
        isActive: true,
      },
    });
  });

  it("imports valid CSV rows as DRAFT products/variants with RECEIVE inventory movements and deletes pending CSV", async () => {
    const importJobId = generateUuidV7();
    const storageKey = `uploads/pending/imports/${importJobId}.csv`;
    const csv = [
      CSV_HEADER,
      "atelier-trench,Atelier Trench,outerwear,AE-TRENCH-BLK-M,2490000,1990000,980,62019090,Trench Coat,Aura Elite Pvt Ltd,1 Unit,12,Obsidian,#161617,M",
      "atelier-trench,Atelier Trench,outerwear,AE-TRENCH-BLK-L,2490000,1990000,1010,62019090,Trench Coat,Aura Elite Pvt Ltd,1 Unit,0,Obsidian,#161617,L",
    ].join("\n");

    storage.seed(PRIVATE_BUCKET, storageKey, `\uFEFF${csv}`);

    await prisma.importJob.create({
      data: {
        id: importJobId,
        type: "CATALOG_CSV",
        status: "PENDING",
        storageKey,
        originalFilename: "trench.csv",
        requestedByStaffId: staffId,
      },
    });

    await processCatalogImportJob(
      { prisma, storage, redis, logger: silentLogger, privateBucket: PRIVATE_BUCKET },
      { importJobId },
    );

    const job = await prisma.importJob.findUniqueOrThrow({ where: { id: importJobId } });
    expect(job.status).toBe("COMPLETED");
    expect(job.totalRows).toBe(2);
    expect(job.processedRows).toBe(2);
    expect(job.errorCount).toBe(0);
    expect(job.completedAt).not.toBeNull();
    expect(storage.has(PRIVATE_BUCKET, storageKey)).toBe(false);

    const product = await prisma.product.findUniqueOrThrow({
      where: { slug: "atelier-trench" },
      include: { categories: true, variants: { orderBy: { sku: "asc" } } },
    });
    expect(product.status).toBe("DRAFT");
    expect(product.categories).toHaveLength(1);
    expect(product.categories[0]?.isPrimary).toBe(true);
    expect(product.variants).toHaveLength(2);

    const variantM = product.variants.find((v) => v.sku === "AE-TRENCH-BLK-M")!;
    const levelM = await prisma.inventoryLevel.findUniqueOrThrow({
      where: { warehouseId_variantId: { warehouseId, variantId: variantM.id } },
    });
    expect(levelM.onHandSellable).toBe(12);

    const movements = await prisma.inventoryMovement.findMany({
      where: { inventoryLevelId: levelM.id },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]?.movementType).toBe("RECEIVE");
    expect(movements[0]?.quantityDelta).toBe(12);
    expect(movements[0]?.referenceType).toBe("CATALOG_IMPORT");
    expect(movements[0]?.referenceId).toBe(importJobId);
    expect(movements[0]?.actorStaffId).toBe(staffId);

    // Zero initialStock should not create a RECEIVE movement
    const variantL = product.variants.find((v) => v.sku === "AE-TRENCH-BLK-L")!;
    const levelL = await prisma.inventoryLevel.findUniqueOrThrow({
      where: { warehouseId_variantId: { warehouseId, variantId: variantL.id } },
    });
    expect(levelL.onHandSellable).toBe(0);
    const movementsL = await prisma.inventoryMovement.findMany({
      where: { inventoryLevelId: levelL.id },
    });
    expect(movementsL).toHaveLength(0);

    const audit = await prisma.auditLog.findFirst({
      where: {
        entityType: "import_job",
        entityId: importJobId,
        action: "catalog_import.completed",
      },
    });
    expect(audit).not.toBeNull();
  });

  it("logs row-level errors for invalid rows without corrupting valid rows", async () => {
    const importJobId = generateUuidV7();
    const storageKey = `uploads/pending/imports/${importJobId}.csv`;
    const csv = [
      CSV_HEADER,
      // Row 1: valid
      "cashmere-cape,Cashmere Cape,outerwear,AE-CAPE-01,1500000,1200000,700,62019090,Cape,Aura Elite,1 Unit,5,Obsidian,#111111,S",
      // Row 2: sellingPricePaise > mrpPaise
      "bad-price-coat,Bad Price Coat,outerwear,AE-BAD-PRICE,1000000,1500000,700,62019090,Coat,Aura Elite,1 Unit,5,Obsidian,#111111,M",
      // Row 3: duplicate SKU (from row 1)
      "dup-sku-coat,Dup SKU Coat,outerwear,AE-CAPE-01,1500000,1200000,700,62019090,Coat,Aura Elite,1 Unit,5,Obsidian,#111111,L",
      // Row 4: missing HSN
      "no-hsn-coat,No HSN Coat,outerwear,AE-NO-HSN,1500000,1200000,700,,Coat,Aura Elite,1 Unit,5,Obsidian,#111111,XL",
      // Row 5: float paise
      "float-price-coat,Float Coat,outerwear,AE-FLOAT,1500.50,1200000,700,62019090,Coat,Aura Elite,1 Unit,5,Obsidian,#111111,M",
      // Row 6: unknown category
      "bad-cat-coat,Bad Cat Coat,nonexistent,AE-BAD-CAT,1500000,1200000,700,62019090,Coat,Aura Elite,1 Unit,5,Obsidian,#111111,M",
    ].join("\n");

    storage.seed(PRIVATE_BUCKET, storageKey, csv);

    await prisma.importJob.create({
      data: {
        id: importJobId,
        type: "CATALOG_CSV",
        status: "PENDING",
        storageKey,
        requestedByStaffId: staffId,
      },
    });

    await processCatalogImportJob(
      { prisma, storage, redis, logger: silentLogger, privateBucket: PRIVATE_BUCKET },
      { importJobId },
    );

    const job = await prisma.importJob.findUniqueOrThrow({ where: { id: importJobId } });
    expect(job.status).toBe("COMPLETED_WITH_ERRORS");
    expect(job.totalRows).toBe(6);
    expect(job.processedRows).toBe(6);
    expect(job.errorCount).toBe(5);
    expect(storage.has(PRIVATE_BUCKET, storageKey)).toBe(false);

    const errors = importJobErrorSchema.array().parse(job.errorsJson);
    expect(errors.map((e) => e.row)).toEqual([2, 3, 4, 5, 6]);
    expect(errors[0]?.field).toBe("sellingPricePaise");
    expect(errors[1]?.field).toBe("sku");
    expect(errors[2]?.field).toBe("hsnCode");
    expect(errors[3]?.field).toBe("mrpPaise");
    expect(errors[4]?.field).toBe("categorySlug");

    const products = await prisma.product.findMany();
    expect(products).toHaveLength(1);
    expect(products[0]?.slug).toBe("cashmere-cape");
  });

  it("rejects non-quarantine storageKey without reading or deleting the object", async () => {
    const importJobId = generateUuidV7();
    const evilKey = "media/some-product/GALLERY_PRIMARY/secret.csv";
    storage.seed(PRIVATE_BUCKET, evilKey, CSV_HEADER);

    await prisma.importJob.create({
      data: {
        id: importJobId,
        type: "CATALOG_CSV",
        status: "PENDING",
        storageKey: evilKey,
        requestedByStaffId: staffId,
      },
    });

    await processCatalogImportJob(
      { prisma, storage, redis, logger: silentLogger, privateBucket: PRIVATE_BUCKET },
      { importJobId },
    );

    const job = await prisma.importJob.findUniqueOrThrow({ where: { id: importJobId } });
    expect(job.status).toBe("FAILED");
    expect(job.errorCount).toBe(1);
    expect(storage.getCalls).toHaveLength(0);
    expect(storage.deleteCalls).toHaveLength(0);
    expect(storage.has(PRIVATE_BUCKET, evilKey)).toBe(true);
  });

  it("fails oversized CSV cleanly and deletes pending quarantine object", async () => {
    const importJobId = generateUuidV7();
    const storageKey = `uploads/pending/imports/${importJobId}.csv`;
    storage.seed(PRIVATE_BUCKET, storageKey, Buffer.alloc(MAX_CATALOG_CSV_BYTES + 1, 0x41));

    await prisma.importJob.create({
      data: {
        id: importJobId,
        type: "CATALOG_CSV",
        status: "PENDING",
        storageKey,
        requestedByStaffId: staffId,
      },
    });

    await processCatalogImportJob(
      { prisma, storage, redis, logger: silentLogger, privateBucket: PRIVATE_BUCKET },
      { importJobId },
    );

    const job = await prisma.importJob.findUniqueOrThrow({ where: { id: importJobId } });
    expect(job.status).toBe("FAILED");
    expect(storage.has(PRIVATE_BUCKET, storageKey)).toBe(false);
  });

  it("preserves pending CSV and rethrows on non-final transient error, then fails on final attempt", async () => {
    const importJobId = generateUuidV7();
    const storageKey = `uploads/pending/imports/${importJobId}.csv`;
    storage.seed(PRIVATE_BUCKET, storageKey, CSV_HEADER);
    storage.getError = new Error("S3 temporary timeout");

    await prisma.importJob.create({
      data: {
        id: importJobId,
        type: "CATALOG_CSV",
        status: "PENDING",
        storageKey,
        requestedByStaffId: staffId,
      },
    });

    await expect(
      processCatalogImportJob(
        { prisma, storage, redis, logger: silentLogger, privateBucket: PRIVATE_BUCKET },
        { importJobId },
        { isFinalAttempt: false },
      ),
    ).rejects.toThrow("S3 temporary timeout");

    expect(storage.has(PRIVATE_BUCKET, storageKey)).toBe(true);
    const midJob = await prisma.importJob.findUniqueOrThrow({ where: { id: importJobId } });
    expect(midJob.status).toBe("PROCESSING");

    await processCatalogImportJob(
      { prisma, storage, redis, logger: silentLogger, privateBucket: PRIVATE_BUCKET },
      { importJobId },
      { isFinalAttempt: true },
    );

    const finalJob = await prisma.importJob.findUniqueOrThrow({ where: { id: importJobId } });
    expect(finalJob.status).toBe("FAILED");
    expect(storage.has(PRIVATE_BUCKET, storageKey)).toBe(false);
    const errors = importJobErrorSchema.array().parse(finalJob.errorsJson);
    expect(errors[0]?.message).not.toContain("S3 temporary timeout");
  });

  it("processes a queued BullMQ job end-to-end on CATALOG_IMPORT queue", async () => {
    const importJobId = generateUuidV7();
    const storageKey = `uploads/pending/imports/${importJobId}.csv`;
    const csv = [
      CSV_HEADER,
      "queue-overcoat,Queue Overcoat,outerwear,AE-QUEUE-01,2000000,1800000,1100,62019090,Overcoat,Aura Elite,1 Unit,3,,,L",
    ].join("\n");
    storage.seed(PRIVATE_BUCKET, storageKey, csv);

    await prisma.importJob.create({
      data: {
        id: importJobId,
        type: "CATALOG_CSV",
        status: "PENDING",
        storageKey,
        requestedByStaffId: staffId,
      },
    });

    const queue = new Queue<CatalogImportJobData>(QUEUE_NAMES.CATALOG_IMPORT, {
      connection: redis,
    });
    const donePromise = new Promise<void>((resolve, reject) => {
      const worker = new Worker<CatalogImportJobData>(
        QUEUE_NAMES.CATALOG_IMPORT,
        async (job) => {
          await processCatalogImportJob(
            { prisma, storage, redis, logger: silentLogger, privateBucket: PRIVATE_BUCKET },
            job.data,
          );
        },
        { connection: redis, concurrency: 1 },
      );
      worker.on("completed", () => {
        void worker.close().then(resolve, reject);
      });
      worker.on("failed", (_job, err) => {
        void worker.close().finally(() => reject(err));
      });
    });

    try {
      await queue.add("import-catalog-csv", { importJobId }, { jobId: importJobId });
      await donePromise;

      const job = await prisma.importJob.findUniqueOrThrow({ where: { id: importJobId } });
      expect(job.status).toBe("COMPLETED");
      const variant = await prisma.productVariant.findUniqueOrThrow({
        where: { sku: "AE-QUEUE-01" },
      });
      expect(variant.titleSuffix).toBe("L");
    } finally {
      await queue.close();
    }
  });

  it("records INT4-overflowing weightGrams and initialStock as row-level errors without aborting valid rows", async () => {
    const importJobId = generateUuidV7();
    const storageKey = `uploads/pending/imports/${importJobId}.csv`;
    const csv = [
      CSV_HEADER,
      // Row 1: weightGrams exceeds PostgreSQL INT4 max (2_147_483_647)
      "heavy-coat,Heavy Coat,outerwear,AE-HEAVY-01,1500000,1200000,3000000000,62019090,Coat,Aura Elite,1 Unit,5,Obsidian,#111111,M",
      // Row 2: initialStock exceeds PostgreSQL INT4 max (2_147_483_647)
      "huge-stock-coat,Huge Stock Coat,outerwear,AE-HUGE-01,1500000,1200000,700,62019090,Coat,Aura Elite,1 Unit,3000000000,Obsidian,#111111,L",
      // Row 3: valid
      "good-coat,Good Coat,outerwear,AE-GOOD-01,1500000,1200000,700,62019090,Coat,Aura Elite,1 Unit,4,Obsidian,#111111,S",
    ].join("\n");

    storage.seed(PRIVATE_BUCKET, storageKey, csv);

    await prisma.importJob.create({
      data: {
        id: importJobId,
        type: "CATALOG_CSV",
        status: "PENDING",
        storageKey,
        requestedByStaffId: staffId,
      },
    });

    await processCatalogImportJob(
      { prisma, storage, redis, logger: silentLogger, privateBucket: PRIVATE_BUCKET },
      { importJobId },
    );

    const job = await prisma.importJob.findUniqueOrThrow({ where: { id: importJobId } });
    expect(job.status).toBe("COMPLETED_WITH_ERRORS");
    expect(job.totalRows).toBe(3);
    expect(job.processedRows).toBe(3);
    expect(job.errorCount).toBe(2);
    expect(storage.has(PRIVATE_BUCKET, storageKey)).toBe(false);

    const errors = importJobErrorSchema.array().parse(job.errorsJson);
    expect(errors).toHaveLength(2);
    expect(errors[0]?.row).toBe(1);
    expect(errors[0]?.field).toBe("weightGrams");
    expect(errors[0]?.message).toContain("2147483647");
    expect(errors[1]?.row).toBe(2);
    expect(errors[1]?.field).toBe("initialStock");
    expect(errors[1]?.message).toContain("2147483647");

    const products = await prisma.product.findMany();
    expect(products).toHaveLength(1);
    expect(products[0]?.slug).toBe("good-coat");
  });
});
