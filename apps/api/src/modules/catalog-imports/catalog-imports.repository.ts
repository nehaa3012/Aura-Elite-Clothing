import { importJobErrorSchema, type ExportCsvQuery, type ImportJobDto } from "@aura/contracts";
import type { Prisma, PrismaClient } from "@aura/db";
import { toSafeInteger } from "@aura/utils";

const IMPORT_JOB_SELECT = {
  id: true,
  type: true,
  status: true,
  originalFilename: true,
  totalRows: true,
  processedRows: true,
  errorCount: true,
  errorsJson: true,
  requestedByStaffId: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ImportJobSelect;

type ImportJobRow = Prisma.ImportJobGetPayload<{ select: typeof IMPORT_JOB_SELECT }>;

export function toImportJobDto(row: ImportJobRow): ImportJobDto {
  let errorsJson: ImportJobDto["errorsJson"] = null;
  if (Array.isArray(row.errorsJson)) {
    const parsed = importJobErrorSchema.array().safeParse(row.errorsJson);
    errorsJson = parsed.success ? parsed.data : null;
  }

  return {
    id: row.id,
    type: row.type,
    status: row.status,
    originalFilename: row.originalFilename,
    totalRows: row.totalRows,
    processedRows: row.processedRows,
    errorCount: row.errorCount,
    errorsJson,
    requestedByStaffId: row.requestedByStaffId,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createImportJobTx(
  tx: Prisma.TransactionClient,
  data: {
    id: string;
    type: string;
    storageKey: string;
    originalFilename: string | null;
    requestedByStaffId: string;
  },
): Promise<ImportJobRow> {
  return tx.importJob.create({
    data: {
      id: data.id,
      type: data.type,
      status: "PENDING",
      storageKey: data.storageKey,
      originalFilename: data.originalFilename,
      requestedByStaffId: data.requestedByStaffId,
    },
    select: IMPORT_JOB_SELECT,
  });
}

export async function findImportJobById(
  prisma: PrismaClient,
  id: string,
): Promise<ImportJobRow | null> {
  return prisma.importJob.findUnique({
    where: { id },
    select: IMPORT_JOB_SELECT,
  });
}

export async function markImportJobFailed(
  prisma: PrismaClient,
  id: string,
  message: string,
): Promise<void> {
  await prisma.importJob.updateMany({
    where: { id, status: "PENDING" },
    data: {
      status: "FAILED",
      errorCount: 1,
      errorsJson: [{ row: 1, message }],
      completedAt: new Date(),
    },
  });
}

export interface ExportCsvProductRow {
  productSlug: string;
  title: string;
  subtitle: string;
  status: string;
  categorySlug: string;
  sku: string;
  mrpPaise: string;
  sellingPricePaise: string;
  weightGrams: string;
  hsnCode: string;
  countryOfOrigin: string;
  genericName: string;
  manufacturerDetails: string;
  netQuantity: string;
  colorName: string;
  colorHex: string;
  sizeLabel: string;
  onHandSellable: string;
  currency: string;
}

export async function findDefaultWarehouseId(prisma: PrismaClient): Promise<string | null> {
  const row = await prisma.warehouse.findFirst({
    where: { isDefault: true, isActive: true },
    select: { id: true },
  });
  return row?.id ?? null;
}

export async function fetchProductsForExportBatch(
  prisma: PrismaClient,
  query: ExportCsvQuery,
  defaultWarehouseId: string | null,
  cursorId: string | null,
  take = 200,
): Promise<{ rows: ExportCsvProductRow[]; nextCursor: string | null }> {
  const where: Prisma.ProductWhereInput = {};
  if (query.status) {
    where.status = query.status;
  }
  if (query.categoryId) {
    where.categories = {
      some: { categoryId: query.categoryId },
    };
  }

  const products = await prisma.product.findMany({
    where,
    take,
    ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
    orderBy: [{ id: "asc" }],
    select: {
      id: true,
      slug: true,
      title: true,
      subtitle: true,
      status: true,
      baseMrpPaise: true,
      baseSellingPricePaise: true,
      currency: true,
      hsnCode: true,
      countryOfOrigin: true,
      genericName: true,
      manufacturerDetails: true,
      netQuantity: true,
      categories: {
        select: {
          isPrimary: true,
          category: { select: { slug: true } },
        },
        orderBy: [{ isPrimary: "desc" }, { categoryId: "asc" }],
        take: 1,
      },
      variants: {
        orderBy: [{ sortOrder: "asc" }, { sku: "asc" }],
        select: {
          sku: true,
          mrpPaise: true,
          sellingPricePaise: true,
          weightGrams: true,
          currency: true,
          attributeValues: {
            select: {
              attribute: { select: { code: true } },
              attributeValue: { select: { label: true, swatchHex: true } },
            },
          },
          inventoryLevels: defaultWarehouseId
            ? {
                where: { warehouseId: defaultWarehouseId },
                select: { onHandSellable: true },
                take: 1,
              }
            : false,
        },
      },
    },
  });

  const rows: ExportCsvProductRow[] = [];

  for (const product of products) {
    const primaryCategorySlug = product.categories[0]?.category.slug ?? "";
    const baseFields = {
      productSlug: product.slug,
      title: product.title,
      subtitle: product.subtitle ?? "",
      status: product.status,
      categorySlug: primaryCategorySlug,
      hsnCode: product.hsnCode ?? "",
      countryOfOrigin: product.countryOfOrigin,
      genericName: product.genericName ?? "",
      manufacturerDetails: product.manufacturerDetails ?? "",
      netQuantity: product.netQuantity ?? "",
    };

    if (product.variants.length === 0) {
      rows.push({
        ...baseFields,
        sku: "",
        mrpPaise: String(toSafeInteger(product.baseMrpPaise, "baseMrpPaise")),
        sellingPricePaise: String(
          toSafeInteger(product.baseSellingPricePaise, "baseSellingPricePaise"),
        ),
        weightGrams: "",
        colorName: "",
        colorHex: "",
        sizeLabel: "",
        onHandSellable: "",
        currency: product.currency,
      });
      continue;
    }

    for (const variant of product.variants) {
      let colorName = "";
      let colorHex = "";
      let sizeLabel = "";

      for (const av of variant.attributeValues) {
        if (av.attribute.code === "color") {
          colorName = av.attributeValue.label;
          colorHex = av.attributeValue.swatchHex ?? "";
        } else if (av.attribute.code === "size") {
          sizeLabel = av.attributeValue.label;
        }
      }

      const inventoryLevels = Array.isArray(variant.inventoryLevels) ? variant.inventoryLevels : [];
      const onHand = inventoryLevels[0]?.onHandSellable;

      rows.push({
        ...baseFields,
        sku: variant.sku,
        mrpPaise: String(toSafeInteger(variant.mrpPaise, "mrpPaise")),
        sellingPricePaise: String(toSafeInteger(variant.sellingPricePaise, "sellingPricePaise")),
        weightGrams: String(variant.weightGrams),
        colorName,
        colorHex,
        sizeLabel,
        onHandSellable: onHand !== undefined ? String(onHand) : "0",
        currency: variant.currency,
      });
    }
  }

  const nextCursor = products.length === take ? (products[products.length - 1]?.id ?? null) : null;
  return { rows, nextCursor };
}
