import { createApiClient, ApiClientError } from "@aura/api-client";
import type {
  AdminProductDetail,
  AdminProductsPage,
  AdminVariantDto,
  AttachProductMediaBody,
  AttributeDto,
  AttributeValueDto,
  AuditLogsPage,
  CategoryDto,
  CollectionDto,
  ConfirmMediaResponse,
  CreateAttributeBody,
  CreateAttributeValueBody,
  CreateCategoryBody,
  CreateCollectionBody,
  CreateCsvImportBody,
  CreateProductBody,
  CreateSizeGuideBody,
  CreateStockAdjustmentBody,
  GenerateVariantsBody,
  ImportJobDto,
  InventoryLevelsPage,
  InventoryMovementsPage,
  MediaAssetDto,
  PresignCsvImportBody,
  PresignCsvImportResponse,
  PresignMediaBody,
  PresignMediaResponse,
  ProductMediaItem,
  ProductMediaListResponse,
  ProductStatus,
  ReorderProductMediaBody,
  SizeGuideDto,
  StaffSummary,
  StockAdjustmentDto,
  UpdateCategoryBody,
  UpdateCollectionBody,
  UpdateMediaMetadataBody,
  UpdateProductBody,
  UpdateSizeGuideBody,
  UpdateVariantBody,
  WarehouseDto,
} from "@aura/contracts";
import { API_BASE_URL } from "./auth-client";

const client = createApiClient({ baseUrl: API_BASE_URL });

function toQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

export const adminApi = {
  // Categories
  listCategories: () =>
    client.request<{ items: CategoryDto[] }>("/admin/categories", { cache: "no-store" }),
  createCategory: (body: CreateCategoryBody) =>
    client.request<CategoryDto>("/admin/categories", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateCategory: (id: string, body: UpdateCategoryBody) =>
    client.request<CategoryDto>(`/admin/categories/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  // Collections
  listCollections: () =>
    client.request<{ items: CollectionDto[] }>("/admin/collections", { cache: "no-store" }),
  createCollection: (body: CreateCollectionBody) =>
    client.request<CollectionDto>("/admin/collections", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateCollection: (id: string, body: UpdateCollectionBody) =>
    client.request<CollectionDto>(`/admin/collections/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  // Attributes & Values
  listAttributes: () =>
    client.request<{ items: AttributeDto[] }>("/admin/attributes", { cache: "no-store" }),
  createAttribute: (body: CreateAttributeBody) =>
    client.request<AttributeDto>("/admin/attributes", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createAttributeValue: (attributeId: string, body: CreateAttributeValueBody) =>
    client.request<AttributeValueDto>(
      `/admin/attributes/${encodeURIComponent(attributeId)}/values`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),

  // Size Guides
  listSizeGuides: () =>
    client.request<{ items: SizeGuideDto[] }>("/admin/size-guides", { cache: "no-store" }),
  createSizeGuide: (body: CreateSizeGuideBody) =>
    client.request<SizeGuideDto>("/admin/size-guides", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateSizeGuide: (id: string, body: UpdateSizeGuideBody) =>
    client.request<SizeGuideDto>(`/admin/size-guides/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  // Products & Variants
  listProducts: (params?: {
    cursor?: string;
    limit?: number;
    status?: ProductStatus;
    categoryId?: string;
    collectionId?: string;
    q?: string;
  }) =>
    client.request<AdminProductsPage>(
      `/admin/products${toQueryString({
        cursor: params?.cursor,
        limit: params?.limit,
        status: params?.status,
        categoryId: params?.categoryId,
        collectionId: params?.collectionId,
        q: params?.q,
      })}`,
      { cache: "no-store" },
    ),
  getProduct: (id: string) =>
    client.request<AdminProductDetail>(`/admin/products/${encodeURIComponent(id)}`, {
      cache: "no-store",
    }),
  createProduct: (body: CreateProductBody) =>
    client.request<AdminProductDetail>("/admin/products", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateProduct: (id: string, body: UpdateProductBody) =>
    client.request<AdminProductDetail>(`/admin/products/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  generateVariants: (productId: string, body: GenerateVariantsBody) =>
    client.request<{ items: AdminVariantDto[] }>(
      `/admin/products/${encodeURIComponent(productId)}/variants/generate`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),
  updateVariant: (variantId: string, body: UpdateVariantBody) =>
    client.request<AdminVariantDto>(`/admin/variants/${encodeURIComponent(variantId)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  publishProduct: (id: string) =>
    client.request<{ id: string; status: "ACTIVE"; publishedAt: string }>(
      `/admin/products/${encodeURIComponent(id)}/publish`,
      { method: "POST" },
    ),
  unpublishProduct: (id: string) =>
    client.request<{ id: string; status: "UNPUBLISHED" }>(
      `/admin/products/${encodeURIComponent(id)}/unpublish`,
      { method: "POST" },
    ),
  archiveProduct: (id: string) =>
    client.request<{ id: string; status: "ARCHIVED"; archivedAt: string }>(
      `/admin/products/${encodeURIComponent(id)}/archive`,
      { method: "POST" },
    ),

  // Media
  presignMedia: (body: PresignMediaBody) =>
    client.request<PresignMediaResponse>("/admin/media/presign", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  confirmMedia: (mediaAssetId: string) =>
    client.request<ConfirmMediaResponse>(
      `/admin/media/${encodeURIComponent(mediaAssetId)}/confirm`,
      {
        method: "POST",
      },
    ),
  getMediaAsset: (mediaAssetId: string) =>
    client.request<MediaAssetDto>(`/admin/media/${encodeURIComponent(mediaAssetId)}`, {
      cache: "no-store",
    }),
  updateMediaMetadata: (mediaAssetId: string, body: UpdateMediaMetadataBody) =>
    client.request<MediaAssetDto>(`/admin/media/${encodeURIComponent(mediaAssetId)}/metadata`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  attachProductMedia: (productId: string, body: AttachProductMediaBody) =>
    client.request<ProductMediaItem>(
      `/admin/media/products/${encodeURIComponent(productId)}/attach`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),
  reorderProductMedia: (productId: string, body: ReorderProductMediaBody) =>
    client.request<ProductMediaListResponse>(
      `/admin/media/products/${encodeURIComponent(productId)}/reorder`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      },
    ),
  detachProductMedia: (productId: string, productMediaId: string) =>
    client.request<void>(
      `/admin/media/products/${encodeURIComponent(productId)}/${encodeURIComponent(productMediaId)}`,
      { method: "DELETE" },
    ),

  // Inventory
  listWarehouses: () =>
    client.request<{ items: WarehouseDto[] }>("/admin/inventory/warehouses", {
      cache: "no-store",
    }),
  listInventory: (params?: {
    cursor?: string;
    limit?: number;
    warehouseId?: string;
    variantId?: string;
    productId?: string;
    lowStockOnly?: boolean;
    q?: string;
  }) =>
    client.request<InventoryLevelsPage>(
      `/admin/inventory${toQueryString({
        cursor: params?.cursor,
        limit: params?.limit,
        warehouseId: params?.warehouseId,
        variantId: params?.variantId,
        productId: params?.productId,
        lowStockOnly: params?.lowStockOnly,
        q: params?.q,
      })}`,
      { cache: "no-store" },
    ),
  createStockAdjustment: (body: CreateStockAdjustmentBody) =>
    client.request<StockAdjustmentDto>("/admin/inventory/adjustments", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listInventoryMovements: (levelId: string, params?: { cursor?: string; limit?: number }) =>
    client.request<InventoryMovementsPage>(
      `/admin/inventory/${encodeURIComponent(levelId)}/movements${toQueryString({
        cursor: params?.cursor,
        limit: params?.limit,
      })}`,
      { cache: "no-store" },
    ),

  // CSV Import / Export
  presignCsvImport: (body: PresignCsvImportBody) =>
    client.request<PresignCsvImportResponse>("/admin/products/import-csv/presign", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createCsvImport: (body: CreateCsvImportBody) =>
    client.request<ImportJobDto>("/admin/products/import-csv", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getCsvImportJob: (id: string) =>
    client.request<ImportJobDto>(`/admin/products/import-csv/${encodeURIComponent(id)}`, {
      cache: "no-store",
    }),

  async downloadProductsCsv(params?: {
    status?: ProductStatus;
    categoryId?: string;
  }): Promise<void> {
    const base = API_BASE_URL.replace(/\/+$/, "");
    const url = `${base}/admin/products/export-csv${toQueryString({
      status: params?.status,
      categoryId: params?.categoryId,
    })}`;
    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`CSV export failed (${response.status})`);
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    const stamp = new Date().toISOString().slice(0, 10);
    link.download = `aura-catalog-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  },

  // Staff (read-only)
  listStaff: () => client.request<{ items: StaffSummary[] }>("/admin/staff", { cache: "no-store" }),

  // Audit Logs
  listAuditLogs: (params?: {
    cursor?: string;
    limit?: number;
    actorId?: string;
    entityType?: string;
  }) =>
    client.request<AuditLogsPage>(
      `/admin/audit-logs${toQueryString({
        cursor: params?.cursor,
        limit: params?.limit,
        actorId: params?.actorId,
        entityType: params?.entityType,
      })}`,
      { cache: "no-store" },
    ),
};
