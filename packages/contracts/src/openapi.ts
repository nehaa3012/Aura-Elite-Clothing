import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { meResponseSchema } from "./auth/index.js";
import {
  adminProductDetailSchema,
  adminProductsPageSchema,
  adminProductsQuerySchema,
  adminVariantDtoSchema,
  archiveProductResponseSchema,
  attributeDtoSchema,
  attributesListResponseSchema,
  attributeValueDtoSchema,
  categoriesListResponseSchema,
  categoryDtoSchema,
  collectionDtoSchema,
  collectionsListResponseSchema,
  createAttributeBodySchema,
  createAttributeValueBodySchema,
  createCategoryBodySchema,
  createCollectionBodySchema,
  createCsvImportBodySchema,
  createProductBodySchema,
  createSizeGuideBodySchema,
  entityIdParamsSchema,
  exportCsvQuerySchema,
  generateVariantsBodySchema,
  generateVariantsResponseSchema,
  importJobDtoSchema,
  presignCsvImportBodySchema,
  presignCsvImportResponseSchema,
  publicCategoryDetailSchema,
  publicCollectionDtoSchema,
  publicCollectionsListResponseSchema,
  publicProductDetailSchema,
  publicProductsPageSchema,
  publicProductsQuerySchema,
  publicRelatedProductsResponseSchema,
  publishProductResponseSchema,
  searchQuerySchema,
  searchResponseSchema,
  searchSuggestQuerySchema,
  searchSuggestResponseSchema,
  sizeGuideDtoSchema,
  sizeGuidesListResponseSchema,
  slugParamsSchema,
  unpublishProductResponseSchema,
  updateAttributeBodySchema,
  updateCategoryBodySchema,
  updateCollectionBodySchema,
  updateProductBodySchema,
  updateSizeGuideBodySchema,
  updateVariantBodySchema,
  variantIdParamsSchema,
} from "./catalog/index.js";
import {
  apiErrorResponseSchema,
  healthLiveResponseSchema,
  healthReadyResponseSchema,
  uuidSchema,
} from "./common/index.js";
import {
  createStockAdjustmentBodySchema,
  inventoryLevelIdParamsSchema,
  inventoryLevelsPageSchema,
  inventoryMovementsPageSchema,
  inventoryMovementsQuerySchema,
  inventoryQuerySchema,
  stockAdjustmentDtoSchema,
  warehousesResponseSchema,
} from "./inventory/index.js";
import {
  attachProductMediaBodySchema,
  confirmMediaResponseSchema,
  mediaAssetDtoSchema,
  mediaIdParamsSchema,
  presignMediaBodySchema,
  presignMediaResponseSchema,
  productMediaItemParamsSchema,
  productMediaItemSchema,
  productMediaListResponseSchema,
  productMediaParamsSchema,
  reorderProductMediaBodySchema,
  updateMediaMetadataBodySchema,
} from "./media/index.js";
import {
  adminMeResponseSchema,
  auditLogsPageSchema,
  auditLogsQuerySchema,
  createStaffBodySchema,
  createStaffResponseSchema,
  staffSummarySchema,
  updateStaffBodySchema,
} from "./staff/index.js";

/** Builds the OpenAPI 3.1 document from the Zod contracts. Register each new endpoint here. */
export function createOpenApiDocument(): ReturnType<OpenApiGeneratorV31["generateDocument"]> {
  const registry = new OpenAPIRegistry();

  registry.registerPath({
    method: "get",
    path: "/health/live",
    responses: {
      200: {
        description: "Process is running",
        content: { "application/json": { schema: healthLiveResponseSchema } },
      },
    },
  });

  const readyContent = { "application/json": { schema: healthReadyResponseSchema } };
  registry.registerPath({
    method: "get",
    path: "/health/ready",
    responses: {
      200: { description: "All dependencies are reachable", content: readyContent },
      503: { description: "At least one dependency is unavailable", content: readyContent },
    },
  });

  const errorContent = { "application/json": { schema: apiErrorResponseSchema } };

  // ===========================================================================
  // Auth & Staff (Phase 2)
  // ===========================================================================

  registry.registerPath({
    method: "get",
    path: "/me",
    responses: {
      200: {
        description: "Authenticated customer profile",
        content: { "application/json": { schema: meResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/me",
    responses: {
      200: {
        description: "Authenticated admin profile",
        content: { "application/json": { schema: adminMeResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
      403: { description: "MFA enrolment required", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/staff",
    responses: {
      200: {
        description: "List admin accounts",
        content: {
          "application/json": { schema: z.strictObject({ items: z.array(staffSummarySchema) }) },
        },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/staff",
    request: {
      body: { content: { "application/json": { schema: createStaffBodySchema } } },
    },
    responses: {
      201: {
        description: "Admin created and set-password invite queued",
        content: { "application/json": { schema: createStaffResponseSchema } },
      },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      409: { description: "Duplicate email", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/staff/{id}",
    request: {
      params: z.object({ id: uuidSchema }),
      body: { content: { "application/json": { schema: updateStaffBodySchema } } },
    },
    responses: {
      200: {
        description: "Updated admin account",
        content: { "application/json": { schema: staffSummarySchema } },
      },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      409: { description: "Cannot disable last active admin", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/staff/{id}/reset-mfa",
    request: {
      params: z.object({ id: uuidSchema }),
    },
    responses: {
      204: { description: "MFA reset and notification queued" },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      404: { description: "Staff member not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/audit-logs",
    request: {
      query: auditLogsQuerySchema,
    },
    responses: {
      200: {
        description: "Cursor-paginated audit logs (newest first)",
        content: { "application/json": { schema: auditLogsPageSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  // ===========================================================================
  // Public Catalog & Search (Phase 3)
  // ===========================================================================

  registry.registerPath({
    method: "get",
    path: "/products",
    request: { query: publicProductsQuerySchema },
    responses: {
      200: {
        description: "Paginated active products",
        content: { "application/json": { schema: publicProductsPageSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/products/{slug}",
    request: { params: slugParamsSchema },
    responses: {
      200: {
        description: "Full active product detail page DTO",
        content: { "application/json": { schema: publicProductDetailSchema } },
      },
      404: { description: "Product not found", content: errorContent },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/products/{slug}/related",
    request: { params: slugParamsSchema },
    responses: {
      200: {
        description: "Related active products",
        content: { "application/json": { schema: publicRelatedProductsResponseSchema } },
      },
      404: { description: "Product not found", content: errorContent },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  registry.registerComponent("schemas", "PublicCategoryNode", {
    type: "object",
    additionalProperties: false,
    required: [
      "id",
      "parentId",
      "name",
      "slug",
      "description",
      "imageUrl",
      "sortOrder",
      "seoTitle",
      "seoDescription",
      "children",
    ],
    properties: {
      id: { type: "string", format: "uuid" },
      parentId: { type: ["string", "null"], format: "uuid" },
      name: { type: "string" },
      slug: { type: "string" },
      description: { type: ["string", "null"] },
      imageUrl: { type: ["string", "null"] },
      sortOrder: { type: "integer" },
      seoTitle: { type: ["string", "null"] },
      seoDescription: { type: ["string", "null"] },
      children: {
        type: "array",
        items: { $ref: "#/components/schemas/PublicCategoryNode" },
      },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/categories",
    responses: {
      200: {
        description: "Hierarchical active category tree",
        content: {
          "application/json": {
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["items"],
              properties: {
                items: {
                  type: "array",
                  items: { $ref: "#/components/schemas/PublicCategoryNode" },
                },
              },
            },
          },
        },
      },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/categories/{slug}",
    request: { params: slugParamsSchema },
    responses: {
      200: {
        description: "Category metadata and SEO",
        content: { "application/json": { schema: publicCategoryDetailSchema } },
      },
      404: { description: "Category not found", content: errorContent },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/collections",
    responses: {
      200: {
        description: "Active collections",
        content: { "application/json": { schema: publicCollectionsListResponseSchema } },
      },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/collections/{slug}",
    request: { params: slugParamsSchema },
    responses: {
      200: {
        description: "Collection metadata, hero, and SEO",
        content: { "application/json": { schema: publicCollectionDtoSchema } },
      },
      404: { description: "Collection not found", content: errorContent },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/search",
    request: { query: searchQuerySchema },
    responses: {
      200: {
        description: "Full-text and trigram product search with facets",
        content: { "application/json": { schema: searchResponseSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/search/suggest",
    request: { query: searchSuggestQuerySchema },
    responses: {
      200: {
        description: "Typeahead suggestions for products and categories",
        content: { "application/json": { schema: searchSuggestResponseSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      429: { description: "Rate limited", content: errorContent },
    },
  });

  // ===========================================================================
  // Admin Catalog (Phase 3)
  // ===========================================================================

  registry.registerPath({
    method: "get",
    path: "/admin/categories",
    responses: {
      200: {
        description: "List all categories",
        content: { "application/json": { schema: categoriesListResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/categories",
    request: { body: { content: { "application/json": { schema: createCategoryBodySchema } } } },
    responses: {
      201: {
        description: "Category created",
        content: { "application/json": { schema: categoryDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      401: { description: "Unauthenticated", content: errorContent },
      409: { description: "Duplicate slug", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/categories/{id}",
    request: {
      params: entityIdParamsSchema,
      body: { content: { "application/json": { schema: updateCategoryBodySchema } } },
    },
    responses: {
      200: {
        description: "Category updated",
        content: { "application/json": { schema: categoryDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Category not found", content: errorContent },
      409: { description: "Duplicate slug", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/collections",
    responses: {
      200: {
        description: "List all collections",
        content: { "application/json": { schema: collectionsListResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/collections",
    request: { body: { content: { "application/json": { schema: createCollectionBodySchema } } } },
    responses: {
      201: {
        description: "Collection created",
        content: { "application/json": { schema: collectionDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      409: { description: "Duplicate slug", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/collections/{id}",
    request: {
      params: entityIdParamsSchema,
      body: { content: { "application/json": { schema: updateCollectionBodySchema } } },
    },
    responses: {
      200: {
        description: "Collection updated",
        content: { "application/json": { schema: collectionDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Collection not found", content: errorContent },
      409: { description: "Duplicate slug", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/attributes",
    responses: {
      200: {
        description: "List attributes with their values",
        content: { "application/json": { schema: attributesListResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/attributes",
    request: { body: { content: { "application/json": { schema: createAttributeBodySchema } } } },
    responses: {
      201: {
        description: "Attribute created",
        content: { "application/json": { schema: attributeDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      409: { description: "Duplicate attribute code", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/attributes/{id}",
    request: {
      params: entityIdParamsSchema,
      body: { content: { "application/json": { schema: updateAttributeBodySchema } } },
    },
    responses: {
      200: {
        description: "Attribute updated",
        content: { "application/json": { schema: attributeDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Attribute not found", content: errorContent },
      409: { description: "Duplicate attribute code", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/attributes/{id}/values",
    request: {
      params: entityIdParamsSchema,
      body: { content: { "application/json": { schema: createAttributeValueBodySchema } } },
    },
    responses: {
      201: {
        description: "Attribute value created",
        content: { "application/json": { schema: attributeValueDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Attribute not found", content: errorContent },
      409: { description: "Duplicate value code for attribute", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/size-guides",
    responses: {
      200: {
        description: "List size guides with measurements",
        content: { "application/json": { schema: sizeGuidesListResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/size-guides",
    request: { body: { content: { "application/json": { schema: createSizeGuideBodySchema } } } },
    responses: {
      201: {
        description: "Size guide created",
        content: { "application/json": { schema: sizeGuideDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      409: { description: "Duplicate size guide name", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/size-guides/{id}",
    request: {
      params: entityIdParamsSchema,
      body: { content: { "application/json": { schema: updateSizeGuideBodySchema } } },
    },
    responses: {
      200: {
        description: "Size guide updated",
        content: { "application/json": { schema: sizeGuideDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Size guide not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/products",
    request: { query: adminProductsQuerySchema },
    responses: {
      200: {
        description: "Cursor-paginated admin products list",
        content: { "application/json": { schema: adminProductsPageSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/products",
    request: { body: { content: { "application/json": { schema: createProductBodySchema } } } },
    responses: {
      201: {
        description: "Draft product created",
        content: { "application/json": { schema: adminProductDetailSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      409: { description: "Duplicate slug", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/products/{id}",
    request: { params: entityIdParamsSchema },
    responses: {
      200: {
        description: "Full admin product detail",
        content: { "application/json": { schema: adminProductDetailSchema } },
      },
      404: { description: "Product not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/products/{id}",
    request: {
      params: entityIdParamsSchema,
      body: { content: { "application/json": { schema: updateProductBodySchema } } },
    },
    responses: {
      200: {
        description: "Product updated",
        content: { "application/json": { schema: adminProductDetailSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Product not found", content: errorContent },
      409: { description: "Duplicate slug", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/products/{id}/variants/generate",
    request: {
      params: entityIdParamsSchema,
      body: { content: { "application/json": { schema: generateVariantsBodySchema } } },
    },
    responses: {
      201: {
        description: "Variants generated with default-warehouse inventory levels",
        content: { "application/json": { schema: generateVariantsResponseSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Product not found", content: errorContent },
      409: { description: "Duplicate SKU or combination hash", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/variants/{variantId}",
    request: {
      params: variantIdParamsSchema,
      body: { content: { "application/json": { schema: updateVariantBodySchema } } },
    },
    responses: {
      200: {
        description: "Variant updated",
        content: { "application/json": { schema: adminVariantDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Variant not found", content: errorContent },
      409: { description: "Duplicate SKU", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/products/{id}/publish",
    request: { params: entityIdParamsSchema },
    responses: {
      200: {
        description: "Product published and outbox event queued",
        content: { "application/json": { schema: publishProductResponseSchema } },
      },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      404: { description: "Product not found", content: errorContent },
      409: { description: "Invalid product state transition", content: errorContent },
      422: { description: "Publish completeness gate failed", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/products/{id}/unpublish",
    request: { params: entityIdParamsSchema },
    responses: {
      200: {
        description: "Product unpublished and outbox event queued",
        content: { "application/json": { schema: unpublishProductResponseSchema } },
      },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      404: { description: "Product not found", content: errorContent },
      409: { description: "Invalid product state transition", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/products/{id}/archive",
    request: { params: entityIdParamsSchema },
    responses: {
      200: {
        description: "Product archived",
        content: { "application/json": { schema: archiveProductResponseSchema } },
      },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      404: { description: "Product not found", content: errorContent },
      409: { description: "Invalid product state transition", content: errorContent },
    },
  });

  // ===========================================================================
  // Admin Media (Phase 3)
  // ===========================================================================

  registry.registerPath({
    method: "post",
    path: "/admin/media/presign",
    request: { body: { content: { "application/json": { schema: presignMediaBodySchema } } } },
    responses: {
      201: {
        description: "Quarantined presigned PUT upload URL issued",
        content: { "application/json": { schema: presignMediaResponseSchema } },
      },
      400: { description: "Validation error or prohibited MIME type", content: errorContent },
      401: { description: "Unauthenticated", content: errorContent },
      404: { description: "Product not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/media/{id}/confirm",
    request: { params: mediaIdParamsSchema },
    responses: {
      202: {
        description: "Media queued for validation or current status returned idempotently",
        content: { "application/json": { schema: confirmMediaResponseSchema } },
      },
      404: { description: "Media asset not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/media/{id}",
    request: { params: mediaIdParamsSchema },
    responses: {
      200: {
        description: "Media asset validation status and metadata",
        content: { "application/json": { schema: mediaAssetDtoSchema } },
      },
      404: { description: "Media asset not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/media/{id}/metadata",
    request: {
      params: mediaIdParamsSchema,
      body: { content: { "application/json": { schema: updateMediaMetadataBodySchema } } },
    },
    responses: {
      200: {
        description: "Media asset metadata updated",
        content: { "application/json": { schema: mediaAssetDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      404: { description: "Media asset not found", content: errorContent },
      422: { description: "Media invalid or poster required", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/media/products/{productId}/attach",
    request: {
      params: productMediaParamsSchema,
      body: { content: { "application/json": { schema: attachProductMediaBodySchema } } },
    },
    responses: {
      201: {
        description: "Media asset attached to product (optionally color- or variant-scoped)",
        content: { "application/json": { schema: productMediaItemSchema } },
      },
      404: { description: "Product or media asset not found", content: errorContent },
      422: { description: "Media not ready or poster required", content: errorContent },
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/admin/media/products/{productId}/reorder",
    request: {
      params: productMediaParamsSchema,
      body: { content: { "application/json": { schema: reorderProductMediaBodySchema } } },
    },
    responses: {
      200: {
        description: "Reordered product media list",
        content: { "application/json": { schema: productMediaListResponseSchema } },
      },
      404: { description: "Product or product media item not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "delete",
    path: "/admin/media/products/{productId}/{productMediaId}",
    request: { params: productMediaItemParamsSchema },
    responses: {
      204: { description: "Media detached from product" },
      404: { description: "Product media not found for product", content: errorContent },
    },
  });

  // ===========================================================================
  // Admin Inventory & CSV (Phase 3)
  // ===========================================================================

  registry.registerPath({
    method: "get",
    path: "/admin/inventory/warehouses",
    responses: {
      200: {
        description: "List active and inactive warehouses",
        content: { "application/json": { schema: warehousesResponseSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/inventory",
    request: { query: inventoryQuerySchema },
    responses: {
      200: {
        description: "Cursor-paginated SKU inventory levels",
        content: { "application/json": { schema: inventoryLevelsPageSchema } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/inventory/adjustments",
    request: {
      body: { content: { "application/json": { schema: createStockAdjustmentBodySchema } } },
    },
    responses: {
      201: {
        description: "Atomic stock adjustment and append-only movement recorded",
        content: { "application/json": { schema: stockAdjustmentDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      404: { description: "Warehouse or variant not found", content: errorContent },
      409: { description: "Insufficient sellable or damaged stock", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/inventory/{levelId}/movements",
    request: {
      params: inventoryLevelIdParamsSchema,
      query: inventoryMovementsQuerySchema,
    },
    responses: {
      200: {
        description: "Cursor-paginated append-only inventory movements",
        content: { "application/json": { schema: inventoryMovementsPageSchema } },
      },
      404: { description: "Inventory level not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/products/import-csv/presign",
    request: {
      body: { content: { "application/json": { schema: presignCsvImportBodySchema } } },
    },
    responses: {
      201: {
        description: "Presigned PUT URL for uploading a CSV file into private quarantine",
        content: { "application/json": { schema: presignCsvImportResponseSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
      503: { description: "Storage provider unavailable", content: errorContent },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/admin/products/import-csv",
    request: { body: { content: { "application/json": { schema: createCsvImportBodySchema } } } },
    responses: {
      202: {
        description: "CSV import job created and queued",
        content: { "application/json": { schema: importJobDtoSchema } },
      },
      400: { description: "Validation error", content: errorContent },
      401: { description: "Unauthenticated or step-up MFA required", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/products/import-csv/{id}",
    request: { params: entityIdParamsSchema },
    responses: {
      200: {
        description: "CSV import job status and row-level errors",
        content: { "application/json": { schema: importJobDtoSchema } },
      },
      404: { description: "Import job not found", content: errorContent },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/admin/products/export-csv",
    request: { query: exportCsvQuerySchema },
    responses: {
      200: {
        description: "Formula-safe CSV export stream",
        content: { "text/csv": { schema: z.string() } },
      },
      401: { description: "Unauthenticated", content: errorContent },
    },
  });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: { title: "Aura Elite Clothing API", version: "1.0.0" },
    servers: [{ url: "/api/v1" }],
  });
}
