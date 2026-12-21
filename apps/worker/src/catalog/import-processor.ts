import { randomUUID } from "node:crypto";
import { parse } from "csv-parse/sync";
import { hexColorSchema, slugSchema, uuidSchema } from "@aura/contracts";
import { Prisma, type ImportJobStatus, type PrismaClient } from "@aura/db";
import { computeCombinationHash, slugify } from "@aura/domain";
import type { Logger } from "@aura/logger";
import type { CatalogImportJobData, Redis } from "@aura/queue";
import { StorageObjectTooLargeError, type StorageProvider } from "@aura/storage";
import { generateUuidV7 } from "@aura/utils";

export const PENDING_CSV_UPLOAD_PREFIX = "uploads/pending/";
export const MAX_CATALOG_CSV_BYTES = 5 * 1024 * 1024;
export const CATALOG_IMPORT_LOCK_TTL_SECONDS = 300;
const MAX_ERROR_ENTRIES = 500;
const MAX_ERROR_MESSAGE_LENGTH = 500;
const GENERIC_PROCESSING_ERROR = "Catalog CSV import failed due to a storage or processing error";
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

export interface CatalogImportLockClient {
  set: Redis["set"];
  eval: Redis["eval"];
}

export interface CatalogImportProcessorDeps {
  prisma: PrismaClient;
  storage: StorageProvider;
  redis: CatalogImportLockClient;
  logger: Logger;
  privateBucket: string;
}

export interface ProcessCatalogImportOptions {
  /**
   * When true, unexpected/transient errors exhaust retries, mark the job FAILED
   * with a generic safe message, and delete the pending quarantine object.
   * When false (default), transient errors rethrow so BullMQ retries the job.
   */
  isFinalAttempt?: boolean;
}

export interface CatalogImportRowError {
  row: number;
  field?: string;
  message: string;
}

const NON_NEGATIVE_INT_STRING = /^\d+$/;
const PG_INT4_MAX = 2_147_483_647;

function parseStrictNonNegativeInt(
  raw: string,
  fieldName: string,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (!NON_NEGATIVE_INT_STRING.test(raw)) {
    throw new Error(`${fieldName} must be a non-negative integer`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a safe non-negative integer`);
  }
  if (value > max) {
    throw new Error(`${fieldName} must be at most ${max}`);
  }
  return value;
}

function getTrimmedField(rawRow: Record<string, string>, key: string): string {
  const value = rawRow[key];
  return typeof value === "string" ? value.trim() : "";
}

function validateRequiredText(
  rawRow: Record<string, string>,
  field: string,
  maxLength: number,
): { ok: true; value: string } | { ok: false; field: string; message: string } {
  const value = getTrimmedField(rawRow, field);
  if (value.length === 0) {
    return { ok: false, field, message: `${field} is required` };
  }
  if (value.length > maxLength) {
    return { ok: false, field, message: `${field} must be at most ${maxLength} characters` };
  }
  return { ok: true, value };
}

interface NormalizedCsvRow {
  productSlug: string;
  title: string;
  subtitle: string | null;
  categorySlug: string;
  sku: string;
  mrpPaise: number;
  sellingPricePaise: number;
  weightGrams: number;
  hsnCode: string;
  genericName: string;
  manufacturerDetails: string;
  netQuantity: string;
  countryOfOrigin: string;
  initialStock: number;
  colorName: string | null;
  colorHex: string | null;
  sizeLabel: string | null;
}

type ParseRowResult =
  { ok: true; data: NormalizedCsvRow } | { ok: false; field?: string; message: string };

function parseAndValidateCsvRow(rawRow: Record<string, string>): ParseRowResult {
  const productSlugParsed = slugSchema.max(220).safeParse(getTrimmedField(rawRow, "productSlug"));
  if (!productSlugParsed.success) {
    return {
      ok: false,
      field: "productSlug",
      message: "productSlug must be a valid lowercase kebab-case slug",
    };
  }

  const titleRes = validateRequiredText(rawRow, "title", 200);
  if (!titleRes.ok) return titleRes;

  const subtitleRaw = getTrimmedField(rawRow, "subtitle");
  if (subtitleRaw.length > 200) {
    return { ok: false, field: "subtitle", message: "subtitle must be at most 200 characters" };
  }

  const categorySlugParsed = slugSchema.max(140).safeParse(getTrimmedField(rawRow, "categorySlug"));
  if (!categorySlugParsed.success) {
    return {
      ok: false,
      field: "categorySlug",
      message: "categorySlug must be a valid lowercase kebab-case slug",
    };
  }

  const skuRes = validateRequiredText(rawRow, "sku", 64);
  if (!skuRes.ok) return skuRes;

  const mrpRaw = getTrimmedField(rawRow, "mrpPaise");
  let mrpPaise: number;
  try {
    mrpPaise = parseStrictNonNegativeInt(mrpRaw, "mrpPaise");
  } catch (err) {
    return { ok: false, field: "mrpPaise", message: (err as Error).message };
  }

  const sellingRaw = getTrimmedField(rawRow, "sellingPricePaise");
  let sellingPricePaise: number;
  try {
    sellingPricePaise = parseStrictNonNegativeInt(sellingRaw, "sellingPricePaise");
  } catch (err) {
    return { ok: false, field: "sellingPricePaise", message: (err as Error).message };
  }

  if (sellingPricePaise > mrpPaise) {
    return {
      ok: false,
      field: "sellingPricePaise",
      message: "sellingPricePaise cannot exceed mrpPaise",
    };
  }

  const weightRaw = getTrimmedField(rawRow, "weightGrams");
  let weightGrams: number;
  try {
    weightGrams = parseStrictNonNegativeInt(weightRaw, "weightGrams", PG_INT4_MAX);
  } catch (err) {
    return { ok: false, field: "weightGrams", message: (err as Error).message };
  }

  if (weightGrams <= 0) {
    return { ok: false, field: "weightGrams", message: "weightGrams must be positive" };
  }

  const hsnRes = validateRequiredText(rawRow, "hsnCode", 10);
  if (!hsnRes.ok) return hsnRes;

  const genericRes = validateRequiredText(rawRow, "genericName", 120);
  if (!genericRes.ok) return genericRes;

  const mfgRes = validateRequiredText(rawRow, "manufacturerDetails", 500);
  if (!mfgRes.ok) return mfgRes;

  const netQtyRes = validateRequiredText(rawRow, "netQuantity", 40);
  if (!netQtyRes.ok) return netQtyRes;

  const originRaw = getTrimmedField(rawRow, "countryOfOrigin");
  const countryOfOrigin = originRaw.length === 0 ? "IN" : originRaw.toUpperCase();
  if (!/^[A-Z]{2}$/.test(countryOfOrigin)) {
    return {
      ok: false,
      field: "countryOfOrigin",
      message: "countryOfOrigin must be a 2-letter ISO country code",
    };
  }

  const initialStockRaw = getTrimmedField(rawRow, "initialStock");
  let initialStock = 0;
  if (initialStockRaw.length > 0) {
    try {
      initialStock = parseStrictNonNegativeInt(initialStockRaw, "initialStock", PG_INT4_MAX);
    } catch (err) {
      return { ok: false, field: "initialStock", message: (err as Error).message };
    }
  }

  const colorNameRaw = getTrimmedField(rawRow, "colorName");
  if (colorNameRaw.length > 80) {
    return { ok: false, field: "colorName", message: "colorName must be at most 80 characters" };
  }

  const colorHexRaw = getTrimmedField(rawRow, "colorHex");
  let colorHex: string | null = null;
  if (colorHexRaw.length > 0) {
    const hexParsed = hexColorSchema.safeParse(colorHexRaw);
    if (!hexParsed.success) {
      return {
        ok: false,
        field: "colorHex",
        message: "colorHex must be a 6-digit hex color (e.g. #161617)",
      };
    }
    colorHex = hexParsed.data.toUpperCase();
  }

  const sizeLabelRaw = getTrimmedField(rawRow, "sizeLabel");
  if (sizeLabelRaw.length > 40) {
    return { ok: false, field: "sizeLabel", message: "sizeLabel must be at most 40 characters" };
  }

  return {
    ok: true,
    data: {
      productSlug: productSlugParsed.data,
      title: titleRes.value,
      subtitle: subtitleRaw.length > 0 ? subtitleRaw : null,
      categorySlug: categorySlugParsed.data,
      sku: skuRes.value,
      mrpPaise,
      sellingPricePaise,
      weightGrams,
      hsnCode: hsnRes.value,
      genericName: genericRes.value,
      manufacturerDetails: mfgRes.value,
      netQuantity: netQtyRes.value,
      countryOfOrigin,
      initialStock,
      colorName: colorNameRaw.length > 0 ? colorNameRaw : null,
      colorHex,
      sizeLabel: sizeLabelRaw.length > 0 ? sizeLabelRaw : null,
    },
  };
}

function sanitizeErrorMessage(raw: string, fallback: string): string {
  let cleaned = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += raw[i];
    }
  }
  const trimmed = cleaned.trim();
  return (trimmed.length > 0 ? trimmed : fallback).slice(0, MAX_ERROR_MESSAGE_LENGTH);
}

function isNoSuchKeyError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) {
    return false;
  }
  const candidate = err as { name?: unknown; Code?: unknown; code?: unknown };
  return (
    candidate.name === "NoSuchKey" ||
    candidate.Code === "NoSuchKey" ||
    candidate.code === "NoSuchKey"
  );
}

function isPrismaUniqueError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

function toJsonErrors(
  errors: readonly CatalogImportRowError[],
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (errors.length === 0) {
    return Prisma.DbNull;
  }
  return errors.slice(0, MAX_ERROR_ENTRIES).map((entry) => ({
    row: entry.row,
    ...(entry.field ? { field: entry.field } : {}),
    message: sanitizeErrorMessage(entry.message, "Row import failed"),
  }));
}

class QuarantineCsvMissingError extends Error {
  constructor() {
    super("Uploaded CSV object was not found in quarantine storage");
    this.name = "QuarantineCsvMissingError";
  }
}

class RowValidationFailure extends Error {
  public readonly field?: string;

  constructor(message: string, field?: string) {
    super(message);
    this.name = "RowValidationFailure";
    if (field !== undefined) {
      this.field = field;
    }
  }
}

async function releaseImportLock(
  deps: CatalogImportProcessorDeps,
  lockKey: string,
  lockToken: string,
  importJobId: string,
): Promise<void> {
  try {
    await deps.redis.eval(RELEASE_LOCK_LUA, 1, lockKey, lockToken);
  } catch (err) {
    deps.logger.warn({ importJobId, lockKey, err }, "Failed to release catalog import lock");
  }
}

async function failImportJob(
  prisma: PrismaClient,
  importJobId: string,
  errors: readonly CatalogImportRowError[],
  counts?: { totalRows?: number; processedRows?: number },
): Promise<void> {
  await prisma.importJob.updateMany({
    where: {
      id: importJobId,
      status: { in: ["PENDING", "PROCESSING"] },
    },
    data: {
      status: "FAILED",
      totalRows: counts?.totalRows ?? 0,
      processedRows: counts?.processedRows ?? 0,
      errorCount: errors.length,
      errorsJson: toJsonErrors(errors),
      completedAt: new Date(),
    },
  });
}

async function upsertAttributeAndValueTx(
  tx: Prisma.TransactionClient,
  input: {
    code: string;
    name: string;
    displayType: "TEXT" | "SWATCH" | "SIZE_BUTTON";
    valueLabel: string;
    swatchHex?: string | null;
  },
): Promise<{ attributeId: string; attributeValueId: string }> {
  const attribute = await tx.attribute.upsert({
    where: { code: input.code },
    update: {},
    create: {
      id: generateUuidV7(),
      code: input.code,
      name: input.name,
      displayType: input.displayType,
      isVariantAxis: true,
    },
    select: { id: true },
  });

  const valueCode = slugify(input.valueLabel).slice(0, 60).replace(/-+$/, "") || "default";
  const value = await tx.attributeValue.upsert({
    where: {
      attributeId_code: {
        attributeId: attribute.id,
        code: valueCode,
      },
    },
    update: {},
    create: {
      id: generateUuidV7(),
      attributeId: attribute.id,
      code: valueCode,
      label: input.valueLabel.slice(0, 80),
      swatchHex: input.swatchHex ?? null,
    },
    select: { id: true },
  });

  return { attributeId: attribute.id, attributeValueId: value.id };
}

/**
 * Processes an async catalog CSV import job from quarantined private storage.
 *
 * Security invariants:
 * - Reads strictly from `deps.privateBucket` with a 5 MB streaming byte cap.
 * - Rejects any `storageKey` outside `uploads/pending/` without reading or deleting it.
 * - Validates every row independently so invalid rows are logged in `errorsJson` without
 *   corrupting valid rows.
 * - Never holds a database transaction open across S3 network calls.
 * - Deletes the pending quarantine object in `finally` only after a terminal status commits.
 */
export async function processCatalogImportJob(
  deps: CatalogImportProcessorDeps,
  data: CatalogImportJobData,
  options: ProcessCatalogImportOptions = {},
): Promise<void> {
  const isFinalAttempt = options.isFinalAttempt ?? false;
  const parsedJobId = uuidSchema.safeParse(data.importJobId);
  if (!parsedJobId.success) {
    deps.logger.error({ importJobId: data.importJobId }, "Invalid catalog import job payload");
    return;
  }

  const importJobId = parsedJobId.data;
  const lockKey = `catalog:import:${importJobId}`;
  const lockToken = randomUUID();
  const acquired = await deps.redis.set(
    lockKey,
    lockToken,
    "EX",
    CATALOG_IMPORT_LOCK_TTL_SECONDS,
    "NX",
  );
  if (acquired !== "OK") {
    deps.logger.debug(
      { importJobId },
      "Catalog import job already locked by another worker; skipping duplicate",
    );
    return;
  }

  let pendingKeyToDelete: string | null = null;
  let shouldDeletePending = false;

  try {
    const jobRow = await deps.prisma.importJob.findUnique({
      where: { id: importJobId },
    });

    if (!jobRow) {
      deps.logger.warn({ importJobId }, "ImportJob row not found; skipping");
      return;
    }

    if (
      jobRow.status === "COMPLETED" ||
      jobRow.status === "COMPLETED_WITH_ERRORS" ||
      jobRow.status === "FAILED"
    ) {
      deps.logger.debug(
        { importJobId, status: jobRow.status },
        "ImportJob already in terminal state; skipping",
      );
      return;
    }

    if (jobRow.status === "PENDING") {
      await deps.prisma.importJob.updateMany({
        where: { id: jobRow.id, status: "PENDING" },
        data: { status: "PROCESSING", startedAt: new Date() },
      });
    }

    if (!jobRow.storageKey.startsWith(PENDING_CSV_UPLOAD_PREFIX)) {
      deps.logger.error(
        { importJobId, storageKey: jobRow.storageKey },
        "Refusing to read or delete non-quarantine CSV storage key",
      );
      await failImportJob(deps.prisma, jobRow.id, [
        { row: 1, field: "storageKey", message: "Invalid quarantine storage key" },
      ]);
      return;
    }
    pendingKeyToDelete = jobRow.storageKey;

    let csvBytes: Buffer;
    try {
      const objectResult = await deps.storage.getObjectBytesWithLimit({
        bucket: deps.privateBucket,
        key: jobRow.storageKey,
        maxBytes: MAX_CATALOG_CSV_BYTES,
      });
      csvBytes = objectResult.body;
    } catch (err) {
      if (isNoSuchKeyError(err)) {
        throw new QuarantineCsvMissingError();
      }
      throw err;
    }

    let rawRecords: Array<Record<string, string>>;
    try {
      const csvText = UTF8_DECODER.decode(csvBytes);
      rawRecords = parse(csvText, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
        relax_column_count: false,
      }) as Array<Record<string, string>>;
    } catch (err) {
      const message =
        err instanceof Error ? sanitizeErrorMessage(err.message, "Malformed CSV") : "Malformed CSV";
      await failImportJob(deps.prisma, jobRow.id, [{ row: 1, message }]);
      shouldDeletePending = true;
      deps.logger.info({ importJobId, message }, "Catalog CSV import failed to parse");
      return;
    }

    const totalRows = rawRecords.length;
    const defaultWarehouse = await deps.prisma.warehouse.findFirst({
      where: { isDefault: true, isActive: true },
      select: { id: true },
    });

    let processedRows = 0;
    let successRows = 0;
    let errorCount = 0;
    const errors: CatalogImportRowError[] = [];

    const recordError = (entry: CatalogImportRowError): void => {
      errorCount += 1;
      if (errors.length < MAX_ERROR_ENTRIES) {
        errors.push({
          row: entry.row,
          ...(entry.field ? { field: entry.field } : {}),
          message: sanitizeErrorMessage(entry.message, "Invalid row"),
        });
      }
    };

    for (let index = 0; index < rawRecords.length; index += 1) {
      const rowNum = index + 1;
      const rawRow = rawRecords[index]!;
      processedRows += 1;

      const validated = parseAndValidateCsvRow(rawRow);
      if (!validated.ok) {
        recordError({
          row: rowNum,
          ...(validated.field ? { field: validated.field } : {}),
          message: validated.message,
        });
        continue;
      }

      const row = validated.data;
      if (row.initialStock > 0 && !defaultWarehouse) {
        recordError({
          row: rowNum,
          field: "initialStock",
          message: "No active default warehouse found to receive initialStock",
        });
        continue;
      }

      try {
        await deps.prisma.$transaction(async (tx) => {
          const existingSku = await tx.productVariant.findUnique({
            where: { sku: row.sku },
            select: { id: true },
          });
          if (existingSku) {
            throw new RowValidationFailure(`Duplicate SKU already exists: ${row.sku}`, "sku");
          }

          const category = await tx.category.findUnique({
            where: { slug: row.categorySlug },
            select: { id: true },
          });
          if (!category) {
            throw new RowValidationFailure(
              `Category not found for slug: ${row.categorySlug}`,
              "categorySlug",
            );
          }

          const product = await tx.product.upsert({
            where: { slug: row.productSlug },
            update: {},
            create: {
              id: generateUuidV7(),
              title: row.title,
              slug: row.productSlug,
              subtitle: row.subtitle,
              status: "DRAFT",
              baseMrpPaise: BigInt(row.mrpPaise),
              baseSellingPricePaise: BigInt(row.sellingPricePaise),
              currency: "INR",
              hsnCode: row.hsnCode,
              countryOfOrigin: row.countryOfOrigin,
              genericName: row.genericName,
              manufacturerDetails: row.manufacturerDetails,
              netQuantity: row.netQuantity,
            },
            select: { id: true },
          });

          const existingCategoryLink = await tx.productCategory.findUnique({
            where: {
              productId_categoryId: {
                productId: product.id,
                categoryId: category.id,
              },
            },
            select: { productId: true },
          });
          if (!existingCategoryLink) {
            const hasPrimary = await tx.productCategory.findFirst({
              where: { productId: product.id, isPrimary: true },
              select: { categoryId: true },
            });
            await tx.productCategory.create({
              data: {
                productId: product.id,
                categoryId: category.id,
                isPrimary: !hasPrimary,
              },
            });
          }

          const attrPairs: Array<{ attributeId: string; attributeValueId: string }> = [];
          const suffixParts: string[] = [];

          if (row.colorName) {
            const pair = await upsertAttributeAndValueTx(tx, {
              code: "color",
              name: "Color",
              displayType: "SWATCH",
              valueLabel: row.colorName,
              swatchHex: row.colorHex,
            });
            attrPairs.push(pair);
            suffixParts.push(row.colorName);
          }

          if (row.sizeLabel) {
            const pair = await upsertAttributeAndValueTx(tx, {
              code: "size",
              name: "Size",
              displayType: "SIZE_BUTTON",
              valueLabel: row.sizeLabel,
            });
            attrPairs.push(pair);
            suffixParts.push(row.sizeLabel);
          }

          if (attrPairs.length === 0) {
            const fallbackPair = await upsertAttributeAndValueTx(tx, {
              code: "size",
              name: "Size",
              displayType: "SIZE_BUTTON",
              valueLabel: "One Size",
            });
            attrPairs.push(fallbackPair);
            suffixParts.push("One Size");
          }

          const combinationHash = computeCombinationHash(attrPairs);
          const existingCombination = await tx.productVariant.findUnique({
            where: {
              productId_combinationHash: {
                productId: product.id,
                combinationHash,
              },
            },
            select: { id: true },
          });
          if (existingCombination) {
            throw new RowValidationFailure(
              `Variant combination already exists for product ${row.productSlug}`,
              "sku",
            );
          }

          const variant = await tx.productVariant.create({
            data: {
              id: generateUuidV7(),
              productId: product.id,
              sku: row.sku,
              combinationHash,
              titleSuffix: suffixParts.join(" / ").slice(0, 120),
              mrpPaise: BigInt(row.mrpPaise),
              sellingPricePaise: BigInt(row.sellingPricePaise),
              currency: "INR",
              weightGrams: row.weightGrams,
              isActive: true,
              attributeValues: {
                create: attrPairs.map((pair) => ({
                  attributeId: pair.attributeId,
                  attributeValueId: pair.attributeValueId,
                })),
              },
            },
            select: { id: true },
          });

          if (defaultWarehouse) {
            const level = await tx.inventoryLevel.create({
              data: {
                id: generateUuidV7(),
                warehouseId: defaultWarehouse.id,
                variantId: variant.id,
                onHandSellable: row.initialStock,
                reserved: 0,
                damaged: 0,
              },
              select: { id: true },
            });

            if (row.initialStock > 0) {
              await tx.inventoryMovement.create({
                data: {
                  id: generateUuidV7(),
                  inventoryLevelId: level.id,
                  movementType: "RECEIVE",
                  quantityDelta: row.initialStock,
                  reservedDelta: 0,
                  damagedDelta: 0,
                  referenceType: "CATALOG_IMPORT",
                  referenceId: jobRow.id,
                  reason: "Initial stock from catalog CSV import",
                  actorStaffId: jobRow.requestedByStaffId,
                },
              });
            }
          }
        });

        successRows += 1;
      } catch (err) {
        if (err instanceof RowValidationFailure) {
          recordError({
            row: rowNum,
            ...(err.field ? { field: err.field } : {}),
            message: err.message,
          });
          continue;
        }
        if (isPrismaUniqueError(err)) {
          recordError({
            row: rowNum,
            field: "sku",
            message: `Duplicate SKU or variant combination for ${row.sku}`,
          });
          continue;
        }
        throw err;
      }
    }

    let finalStatus: ImportJobStatus;
    if (errorCount === 0) {
      finalStatus = "COMPLETED";
    } else if (successRows > 0) {
      finalStatus = "COMPLETED_WITH_ERRORS";
    } else {
      finalStatus = "FAILED";
    }

    await deps.prisma.$transaction(async (tx) => {
      await tx.importJob.updateMany({
        where: { id: jobRow.id, status: { in: ["PENDING", "PROCESSING"] } },
        data: {
          status: finalStatus,
          totalRows,
          processedRows,
          errorCount,
          errorsJson: toJsonErrors(errors),
          completedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          actorStaffId: jobRow.requestedByStaffId,
          action: "catalog_import.completed",
          entityType: "import_job",
          entityId: jobRow.id,
          afterJson: {
            status: finalStatus,
            totalRows,
            processedRows,
            successRows,
            errorCount,
          },
        },
      });
    });

    shouldDeletePending = true;
    deps.logger.info(
      { importJobId, status: finalStatus, totalRows, successRows, errorCount },
      "Catalog CSV import completed",
    );
  } catch (err) {
    if (err instanceof StorageObjectTooLargeError) {
      await failImportJob(deps.prisma, importJobId, [
        { row: 1, field: "storageKey", message: err.message },
      ]);
      shouldDeletePending = true;
      return;
    }
    if (err instanceof QuarantineCsvMissingError) {
      await failImportJob(deps.prisma, importJobId, [
        { row: 1, field: "storageKey", message: err.message },
      ]);
      shouldDeletePending = true;
      return;
    }

    deps.logger.error(
      { importJobId, isFinalAttempt, err },
      "Unexpected error during catalog CSV import",
    );

    if (isFinalAttempt) {
      await failImportJob(deps.prisma, importJobId, [
        { row: 1, message: GENERIC_PROCESSING_ERROR },
      ]);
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
          { importJobId, key: pendingKeyToDelete, err },
          "Failed to delete pending CSV object from private bucket",
        );
      }
    }
    await releaseImportLock(deps, lockKey, lockToken, importJobId);
  }
}
