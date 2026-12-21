import { once } from "node:events";
import type { Response } from "express";
import { stringify } from "csv-stringify";
import type { CreateCsvImportBody, ExportCsvQuery, ImportJobDto } from "@aura/contracts";
import type { CatalogImportQueue } from "@aura/queue";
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

export async function streamCatalogCsvExport(
  deps: CatalogImportServiceDeps,
  query: ExportCsvQuery,
  res: Response,
): Promise<void> {
  const defaultWarehouseId = await findDefaultWarehouseId(deps.prisma);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${EXPORT_CSV_FILENAME}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");

  const stringifier = stringify({
    header: true,
    columns: [...EXPORT_CSV_COLUMNS],
  });

  const finished = once(res, "finish");
  stringifier.pipe(res);

  try {
    let cursorId: string | null = null;
    do {
      const batch = await fetchProductsForExportBatch(
        deps.prisma,
        query,
        defaultWarehouseId,
        cursorId,
      );
      for (const row of batch.rows) {
        const canContinue = stringifier.write(escapeExportRow(row));
        if (!canContinue) {
          await once(stringifier, "drain");
        }
      }
      cursorId = batch.nextCursor;
    } while (cursorId !== null);

    stringifier.end();
    await finished;
  } catch (err) {
    stringifier.destroy(err instanceof Error ? err : new Error("CSV export failed"));
    if (!res.headersSent) {
      throw err;
    }
    res.destroy(err instanceof Error ? err : undefined);
  }
}
