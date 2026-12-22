import { once } from "node:events";
import { finished } from "node:stream/promises";
import type { Response } from "express";
import { stringify } from "csv-stringify";
import type {
  CreateCsvImportBody,
  ExportCsvQuery,
  ImportJobDto,
  PresignCsvImportBody,
  PresignCsvImportResponse,
} from "@aura/contracts";
import type { CatalogImportQueue } from "@aura/queue";
import type { StorageProvider } from "@aura/storage";
import { escapeCsvCell, generateUuidV7 } from "@aura/utils";
import { AppError } from "../../errors/app-error.js";
import type { AdminAuditContext } from "../admin/admin-helpers.js";
import { recordAudit } from "../audit/audit.service.js";
import type { MediaServiceDeps } from "../media/media.service.js";
import {
  createImportJobTx,
  fetchProductsForExportBatch,
  findDefaultWarehouseId,
  findImportJobById,
  markImportJobFailed,
  toImportJobDto,
  type ExportCsvProductRow,
} from "./catalog-imports.repository.js";

export const PENDING_CSV_UPLOAD_PREFIX = "uploads/pending/";
const PENDING_CSV_IMPORT_PREFIX = "uploads/pending/imports/";
const CSV_PRESIGN_EXPIRES_IN_SECONDS = 300;
const EXPORT_CSV_FILENAME = "aura-catalog-export.csv";

export const EXPORT_CSV_COLUMNS: ReadonlyArray<keyof ExportCsvProductRow> = [
  "productSlug",
  "title",
  "subtitle",
  "status",
  "categorySlug",
  "sku",
  "mrpPaise",
  "sellingPricePaise",
  "weightGrams",
  "hsnCode",
  "countryOfOrigin",
  "genericName",
  "manufacturerDetails",
  "netQuantity",
  "colorName",
  "colorHex",
  "sizeLabel",
  "onHandSellable",
  "currency",
];

export interface CatalogImportServiceDeps extends MediaServiceDeps {
  catalogImportQueue?: CatalogImportQueue;
}

function requireCatalogImportQueue(deps: CatalogImportServiceDeps): CatalogImportQueue {
  if (!deps.catalogImportQueue) {
    throw new AppError({
      statusCode: 503,
      code: "PROVIDER_UNAVAILABLE",
      message: "Catalog import queue is not configured.",
    });
  }
  return deps.catalogImportQueue;
}

function requireStorage(deps: CatalogImportServiceDeps): StorageProvider {
  if (!deps.storage) {
    throw new AppError({
      statusCode: 503,
      code: "PROVIDER_UNAVAILABLE",
      message: "Object storage provider is not configured.",
    });
  }
  return deps.storage;
}

export async function presignCsvImport(
  deps: CatalogImportServiceDeps,
  body: PresignCsvImportBody,
  audit: AdminAuditContext,
): Promise<PresignCsvImportResponse> {
  const storage = requireStorage(deps);
  const storageKey = `${PENDING_CSV_IMPORT_PREFIX}${generateUuidV7()}.csv`;

  const presigned = await storage.createPresignedPut({
    bucket: deps.env.S3_PRIVATE_BUCKET,
    key: storageKey,
    contentType: body.contentType,
    contentLength: body.sizeBytes,
    expiresInSeconds: CSV_PRESIGN_EXPIRES_IN_SECONDS,
  });

  await deps.prisma.$transaction(async (tx) => {
    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "catalog_import.presigned",
      entityType: "import_upload",
      entityId: null,
      after: {
        storageKey,
        originalFilename: body.originalFilename,
        contentType: body.contentType,
        sizeBytes: body.sizeBytes,
      },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });
  });

  return {
    storageKey,
    uploadUrl: presigned.url,
    method: "PUT",
    headers: { "Content-Type": body.contentType },
    expiresInSeconds: CSV_PRESIGN_EXPIRES_IN_SECONDS,
  };
}

export async function createCsvImportJob(
  deps: CatalogImportServiceDeps,
  body: CreateCsvImportBody,
  audit: AdminAuditContext,
): Promise<ImportJobDto> {
  if (!body.storageKey.startsWith(PENDING_CSV_UPLOAD_PREFIX)) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: `storageKey must reside under ${PENDING_CSV_UPLOAD_PREFIX}.`,
    });
  }

  const queue = requireCatalogImportQueue(deps);
  const importJobId = generateUuidV7();

  const created = await deps.prisma.$transaction(async (tx) => {
    const job = await createImportJobTx(tx, {
      id: importJobId,
      type: "CATALOG_CSV",
      storageKey: body.storageKey,
      originalFilename: body.originalFilename ?? null,
      requestedByStaffId: audit.actorStaffId,
    });

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "catalog_import.requested",
      entityType: "import_job",
      entityId: job.id,
      after: {
        type: job.type,
        status: job.status,
        storageKey: body.storageKey,
        originalFilename: job.originalFilename,
      },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });

    return job;
  });

  try {
    await queue.add("import-catalog-csv", { importJobId: created.id }, { jobId: created.id });
  } catch (err) {
    deps.logger.error(
      { importJobId: created.id, err },
      "Failed to enqueue catalog CSV import job; marking FAILED",
    );
    await markImportJobFailed(
      deps.prisma,
      created.id,
      "Failed to enqueue catalog import job",
    ).catch((markErr) => {
      deps.logger.warn(
        { importJobId: created.id, err: markErr },
        "Failed to mark import job as FAILED after enqueue error",
      );
    });
    throw err;
  }

  return toImportJobDto(created);
}

export async function getCsvImportJob(
  deps: CatalogImportServiceDeps,
  importJobId: string,
): Promise<ImportJobDto> {
  const row = await findImportJobById(deps.prisma, importJobId);
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Import job not found.",
    });
  }
  return toImportJobDto(row);
}

function escapeExportRow(row: ExportCsvProductRow): Record<keyof ExportCsvProductRow, string> {
  return {
    productSlug: escapeCsvCell(row.productSlug),
    title: escapeCsvCell(row.title),
    subtitle: escapeCsvCell(row.subtitle),
    status: escapeCsvCell(row.status),
    categorySlug: escapeCsvCell(row.categorySlug),
    sku: escapeCsvCell(row.sku),
    mrpPaise: escapeCsvCell(row.mrpPaise),
    sellingPricePaise: escapeCsvCell(row.sellingPricePaise),
    weightGrams: escapeCsvCell(row.weightGrams),
    hsnCode: escapeCsvCell(row.hsnCode),
    countryOfOrigin: escapeCsvCell(row.countryOfOrigin),
    genericName: escapeCsvCell(row.genericName),
    manufacturerDetails: escapeCsvCell(row.manufacturerDetails),
    netQuantity: escapeCsvCell(row.netQuantity),
    colorName: escapeCsvCell(row.colorName),
    colorHex: escapeCsvCell(row.colorHex),
    sizeLabel: escapeCsvCell(row.sizeLabel),
    onHandSellable: escapeCsvCell(row.onHandSellable),
    currency: escapeCsvCell(row.currency),
  };
}

function isPrematureCloseError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "ERR_STREAM_PREMATURE_CLOSE"
  );
}

export async function streamCatalogCsvExport(
  deps: CatalogImportServiceDeps,
  query: ExportCsvQuery,
  res: Response,
): Promise<void> {
  const defaultWarehouseId = await findDefaultWarehouseId(deps.prisma);

  const stringifier = stringify({
    header: true,
    columns: [...EXPORT_CSV_COLUMNS],
  });

  let streamError: unknown = null;
  let clientDisconnected = false;

  // Always attach an error listener so destroy(err) or serializer errors never crash the process.
  stringifier.on("error", (err) => {
    streamError = err;
    deps.logger.error({ err }, "CSV export stringifier error");
  });

  const onResClose = (): void => {
    if (!res.writableEnded) {
      clientDisconnected = true;
    }
  };
  res.once("close", onResClose);

  const onResError = (err: unknown): void => {
    clientDisconnected = true;
    deps.logger.warn({ err }, "CSV export response stream error");
  };
  res.once("error", onResError);

  const abortController = new AbortController();
  const markAbort = (): void => {
    if (!abortController.signal.aborted) {
      abortController.abort();
    }
  };
  res.once("close", markAbort);
  stringifier.once("error", markAbort);

  const waitForDrainOrClose = async (): Promise<boolean> => {
    if (clientDisconnected || res.destroyed || streamError !== null) {
      return false;
    }
    try {
      await once(stringifier, "drain", { signal: abortController.signal });
      return !clientDisconnected && !res.destroyed && streamError === null;
    } catch {
      return false;
    }
  };

  let piped = false;

  try {
    let cursorId: string | null = null;
    let isFirstBatch = true;

    do {
      if (clientDisconnected || res.destroyed || streamError !== null) {
        break;
      }

      const batch = await fetchProductsForExportBatch(
        deps.prisma,
        query,
        defaultWarehouseId,
        cursorId,
      );

      if (clientDisconnected || res.destroyed || streamError !== null) {
        break;
      }

      if (isFirstBatch) {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${EXPORT_CSV_FILENAME}"`);
        res.setHeader("X-Content-Type-Options", "nosniff");
        stringifier.pipe(res);
        piped = true;
        isFirstBatch = false;
      }

      for (const row of batch.rows) {
        if (clientDisconnected || res.destroyed || streamError !== null) {
          break;
        }
        const canContinue = stringifier.write(escapeExportRow(row));
        if (!canContinue) {
          const shouldContinue = await waitForDrainOrClose();
          if (!shouldContinue) {
            break;
          }
        }
      }
      cursorId = batch.nextCursor;
    } while (cursorId !== null);

    if (clientDisconnected || res.destroyed || streamError !== null) {
      stringifier.destroy();
      if (piped && !res.destroyed) {
        res.destroy();
      }
      return;
    }

    stringifier.end();
    await finished(res);
  } catch (err) {
    if (isPrematureCloseError(err)) {
      stringifier.destroy();
      return;
    }
    stringifier.destroy(err instanceof Error ? err : new Error("CSV export failed"));
    if (!piped && !res.headersSent) {
      throw err;
    }
    if (!res.destroyed) {
      res.destroy();
    }
  } finally {
    res.removeListener("close", onResClose);
    res.removeListener("error", onResError);
    res.removeListener("close", markAbort);
    stringifier.removeListener("error", markAbort);
  }
}
