import { z } from "zod";
import {
  booleanQuerySchema,
  currencyCodeSchema,
  hexColorSchema,
  httpUrlSchema,
  isoDateTimeSchema,
  paiseSchema,
  slugSchema,
  uuidSchema,
} from "../common/index.js";
import { productMediaItemSchema, publicMediaItemSchema } from "../media/index.js";

const hsnCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{4,10}$/, "HSN code must contain 4 to 10 digits.");

const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "Country code must be ISO 3166-1 alpha-2.");

const shortSlugSchema = slugSchema.max(140);

export const sizeUnitSchema = z.enum(["CM", "INCH"]);
export type SizeUnit = z.infer<typeof sizeUnitSchema>;

export const productStatusSchema = z.enum(["DRAFT", "ACTIVE", "UNPUBLISHED", "ARCHIVED"]);
export type ProductStatus = z.infer<typeof productStatusSchema>;

export const attributeDisplayTypeSchema = z.enum(["TEXT", "SWATCH", "SIZE_BUTTON"]);
export type AttributeDisplayType = z.infer<typeof attributeDisplayTypeSchema>;

export const stockStatusSchema = z.enum(["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"]);
export type StockStatus = z.infer<typeof stockStatusSchema>;

export const productSortSchema = z.enum(["newest", "price_asc", "price_desc", "popular"]);
export type ProductSort = z.infer<typeof productSortSchema>;

export const importJobStatusSchema = z.enum([
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "COMPLETED_WITH_ERRORS",
  "FAILED",
]);
export type ImportJobStatus = z.infer<typeof importJobStatusSchema>;

export const entityIdParamsSchema = z.strictObject({
  id: uuidSchema,
});

export const variantIdParamsSchema = z.strictObject({
  variantId: uuidSchema,
});

export const slugParamsSchema = z.strictObject({
  slug: slugSchema,
});

// =============================================================================
// Categories
// =============================================================================

const categoryBaseFieldsSchema = z.strictObject({
  parentId: uuidSchema.nullable().optional(),
  name: z.string().trim().min(1).max(120),
  slug: shortSlugSchema.optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  imageUrl: httpUrlSchema.nullable().optional(),
  defaultHsnCode: hsnCodeSchema.nullable().optional(),
  sortOrder: z.number().int().min(0),
  isActive: z.boolean(),
  seoTitle: z.string().trim().max(160).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional(),
});

export const createCategoryBodySchema = categoryBaseFieldsSchema.extend({
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export type CreateCategoryBody = z.infer<typeof createCategoryBodySchema>;

export const updateCategoryBodySchema = categoryBaseFieldsSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  });

export type UpdateCategoryBody = z.infer<typeof updateCategoryBodySchema>;

export const categoryDtoSchema = z.strictObject({
  id: uuidSchema,
  parentId: uuidSchema.nullable(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  defaultHsnCode: z.string().nullable(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type CategoryDto = z.infer<typeof categoryDtoSchema>;

export const categoriesListResponseSchema = z.strictObject({
  items: z.array(categoryDtoSchema),
});

export interface PublicCategoryNode {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
  children: PublicCategoryNode[];
}

export const publicCategoryNodeSchema: z.ZodType<PublicCategoryNode> = z.lazy(() =>
  z.strictObject({
    id: uuidSchema,
    parentId: uuidSchema.nullable(),
    name: z.string(),
    slug: z.string(),
    description: z.string().nullable(),
    imageUrl: z.string().nullable(),
    sortOrder: z.number().int(),
    seoTitle: z.string().nullable(),
    seoDescription: z.string().nullable(),
    children: z.array(publicCategoryNodeSchema),
  }),
);

export const publicCategoriesTreeResponseSchema = z.strictObject({
  items: z.array(publicCategoryNodeSchema),
});

export const publicCategoryDetailSchema = z.strictObject({
  id: uuidSchema,
  parentId: uuidSchema.nullable(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  sortOrder: z.number().int(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  children: z.array(
    z.strictObject({
      id: uuidSchema,
      name: z.string(),
      slug: z.string(),
      imageUrl: z.string().nullable(),
    }),
  ),
});

export type PublicCategoryDetail = z.infer<typeof publicCategoryDetailSchema>;

// =============================================================================
// Collections
// =============================================================================

const collectionBaseFieldsSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  slug: shortSlugSchema.optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  bannerUrl: httpUrlSchema.nullable().optional(),
  startsAt: isoDateTimeSchema.nullable().optional(),
  endsAt: isoDateTimeSchema.nullable().optional(),
  isActive: z.boolean(),
  seoTitle: z.string().trim().max(160).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional(),
});

function validateCollectionWindow(
  data: { startsAt?: string | null; endsAt?: string | null },
  ctx: z.RefinementCtx,
): void {
  if (data.startsAt && data.endsAt && Date.parse(data.endsAt) <= Date.parse(data.startsAt)) {
    ctx.addIssue({
      code: "custom",
      path: ["endsAt"],
      message: "endsAt must be after startsAt.",
    });
  }
}

export const createCollectionBodySchema = collectionBaseFieldsSchema
  .extend({
    isActive: z.boolean().default(true),
  })
  .superRefine(validateCollectionWindow);

export type CreateCollectionBody = z.infer<typeof createCollectionBodySchema>;

export const updateCollectionBodySchema = collectionBaseFieldsSchema
  .partial()
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "At least one field must be provided.",
      });
    }
    validateCollectionWindow(data, ctx);
  });

export type UpdateCollectionBody = z.infer<typeof updateCollectionBodySchema>;

export const collectionDtoSchema = z.strictObject({
  id: uuidSchema,
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  bannerUrl: z.string().nullable(),
  startsAt: isoDateTimeSchema.nullable(),
  endsAt: isoDateTimeSchema.nullable(),
  isActive: z.boolean(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type CollectionDto = z.infer<typeof collectionDtoSchema>;

export const collectionsListResponseSchema = z.strictObject({
  items: z.array(collectionDtoSchema),
});

export const publicCollectionDtoSchema = z.strictObject({
  id: uuidSchema,
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  bannerUrl: z.string().nullable(),
  startsAt: isoDateTimeSchema.nullable(),
  endsAt: isoDateTimeSchema.nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
});

export type PublicCollectionDto = z.infer<typeof publicCollectionDtoSchema>;

export const publicCollectionsListResponseSchema = z.strictObject({
  items: z.array(publicCollectionDtoSchema),
});

// =============================================================================
// Attributes & Values
// =============================================================================

export const createAttributeBodySchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, "Attribute code must be lowercase alphanumeric."),
  name: z.string().trim().min(1).max(80),
  displayType: attributeDisplayTypeSchema,
  isVariantAxis: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});

export type CreateAttributeBody = z.infer<typeof createAttributeBodySchema>;

export const updateAttributeBodySchema = createAttributeBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  });

export type UpdateAttributeBody = z.infer<typeof updateAttributeBodySchema>;

export const createAttributeValueBodySchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, "Value code must be lowercase alphanumeric."),
  label: z.string().trim().min(1).max(80),
  swatchHex: hexColorSchema.nullable().optional(),
  sortOrder: z.number().int().min(0).default(0),
});

export type CreateAttributeValueBody = z.infer<typeof createAttributeValueBodySchema>;

export const attributeValueDtoSchema = z.strictObject({
  id: uuidSchema,
  attributeId: uuidSchema,
  code: z.string(),
  label: z.string(),
  swatchHex: hexColorSchema.nullable(),
  sortOrder: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type AttributeValueDto = z.infer<typeof attributeValueDtoSchema>;

export const attributeDtoSchema = z.strictObject({
  id: uuidSchema,
  code: z.string(),
  name: z.string(),
  displayType: attributeDisplayTypeSchema,
  isVariantAxis: z.boolean(),
  sortOrder: z.number().int(),
  values: z.array(attributeValueDtoSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type AttributeDto = z.infer<typeof attributeDtoSchema>;

export const attributesListResponseSchema = z.strictObject({
  items: z.array(attributeDtoSchema),
});

// =============================================================================
// Size Guides
// =============================================================================

const measurementValueSchema = z.number().finite().positive().max(250).nullable().optional();

export const sizeGuideMeasurementInputSchema = z.strictObject({
  sizeLabel: z.string().trim().min(1).max(20),
  chestIn: measurementValueSchema,
  shoulderIn: measurementValueSchema,
  lengthIn: measurementValueSchema,
  waistIn: measurementValueSchema,
  hipIn: measurementValueSchema,
  inseamIn: measurementValueSchema,
  sortOrder: z.number().int().min(0).default(0),
});

export type SizeGuideMeasurementInput = z.infer<typeof sizeGuideMeasurementInputSchema>;

const sizeGuideBaseFieldsSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  unit: sizeUnitSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
  garmentType: z.string().trim().min(1).max(60),
  measurements: z.array(sizeGuideMeasurementInputSchema).min(1).max(50),
});

export const createSizeGuideBodySchema = sizeGuideBaseFieldsSchema.extend({
  unit: sizeUnitSchema.default("INCH"),
});

export type CreateSizeGuideBody = z.infer<typeof createSizeGuideBodySchema>;

export const updateSizeGuideBodySchema = sizeGuideBaseFieldsSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  });

export type UpdateSizeGuideBody = z.infer<typeof updateSizeGuideBodySchema>;

export const sizeGuideMeasurementDtoSchema = z.strictObject({
  id: uuidSchema,
  sizeGuideId: uuidSchema,
  sizeLabel: z.string(),
  chestIn: z.number().nullable(),
  shoulderIn: z.number().nullable(),
  lengthIn: z.number().nullable(),
  waistIn: z.number().nullable(),
  hipIn: z.number().nullable(),
  inseamIn: z.number().nullable(),
  sortOrder: z.number().int(),
});

export const sizeGuideDtoSchema = z.strictObject({
  id: uuidSchema,
  name: z.string(),
  unit: sizeUnitSchema,
  notes: z.string().nullable(),
  garmentType: z.string(),
  measurements: z.array(sizeGuideMeasurementDtoSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type SizeGuideDto = z.infer<typeof sizeGuideDtoSchema>;

export const sizeGuidesListResponseSchema = z.strictObject({
  items: z.array(sizeGuideDtoSchema),
});

// =============================================================================
// Products & Variants (Admin)
// =============================================================================

const productEditableBaseFieldsSchema = z.strictObject({
  title: z.string().trim().min(1).max(200),
  slug: slugSchema.optional(),
  subtitle: z.string().trim().max(200).nullable().optional(),
  description: z.string().max(20_000),
  genderTarget: z.string().trim().max(30).nullable().optional(),
  fitType: z.string().trim().max(50).nullable().optional(),
  fabricComposition: z.string().trim().max(200).nullable().optional(),
  gsm: z.number().int().min(1).max(2000).nullable().optional(),
  washCare: z.string().trim().max(2000).nullable().optional(),
  modelMeasurements: z.string().trim().max(200).nullable().optional(),
  genericName: z.string().trim().max(120).nullable().optional(),
  hsnCode: hsnCodeSchema.nullable().optional(),
  countryOfOrigin: countryCodeSchema,
  manufacturerDetails: z.string().trim().max(2000).nullable().optional(),
  netQuantity: z.string().trim().max(40).nullable().optional(),
  baseMrpPaise: paiseSchema,
  baseSellingPricePaise: paiseSchema,
  currency: currencyCodeSchema,
  isReturnable: z.boolean(),
  returnWindowDays: z.number().int().min(0).max(90).nullable().optional(),
  sizeGuideId: uuidSchema.nullable().optional(),
  categoryIds: z.array(uuidSchema).max(20).optional(),
  primaryCategoryId: uuidSchema.nullable().optional(),
  collectionIds: z.array(uuidSchema).max(20).optional(),
  tagIds: z.array(uuidSchema).max(50).optional(),
  seoTitle: z.string().trim().max(160).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional(),
});

function validateProductPrices(
  data: { baseMrpPaise?: number; baseSellingPricePaise?: number },
  ctx: z.RefinementCtx,
): void {
  if (
    data.baseMrpPaise !== undefined &&
    data.baseSellingPricePaise !== undefined &&
    data.baseSellingPricePaise > data.baseMrpPaise
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["baseSellingPricePaise"],
      message: "baseSellingPricePaise cannot exceed baseMrpPaise.",
    });
  }
}

export const createProductBodySchema = productEditableBaseFieldsSchema
  .extend({
    description: z.string().max(20_000).default(""),
    countryOfOrigin: countryCodeSchema.default("IN"),
    currency: currencyCodeSchema.default("INR"),
    isReturnable: z.boolean().default(true),
  })
  .superRefine(validateProductPrices);

export type CreateProductBody = z.infer<typeof createProductBodySchema>;

export const updateProductBodySchema = productEditableBaseFieldsSchema
  .partial()
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "At least one field must be provided.",
      });
    }
    validateProductPrices(data, ctx);
  });

export type UpdateProductBody = z.infer<typeof updateProductBodySchema>;

export const adminProductsQuerySchema = z.strictObject({
  cursor: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: productStatusSchema.optional(),
  categoryId: uuidSchema.optional(),
  collectionId: uuidSchema.optional(),
  q: z.string().trim().min(1).max(120).optional(),
});

export type AdminProductsQuery = z.infer<typeof adminProductsQuerySchema>;

export const variantAttributePairInputSchema = z.strictObject({
  attributeId: uuidSchema,
  attributeValueId: uuidSchema,
});

export const generateVariantsBodySchema = z.strictObject({
  skuPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]+$/)
    .min(2)
    .max(24)
    .optional(),
  combinations: z
    .array(
      z
        .strictObject({
          sku: z.string().trim().toUpperCase().min(2).max(64),
          barcode: z.string().trim().min(1).max(64).nullable().optional(),
          titleSuffix: z.string().trim().min(1).max(120),
          mrpPaise: paiseSchema,
          sellingPricePaise: paiseSchema,
          costPricePaise: paiseSchema.nullable().optional(),
          weightGrams: z.number().int().positive().max(50_000),
          lengthCm: z.number().int().positive().max(500).nullable().optional(),
          widthCm: z.number().int().positive().max(500).nullable().optional(),
          heightCm: z.number().int().positive().max(500).nullable().optional(),
          sortOrder: z.number().int().min(0).default(0),
          attributeValues: z.array(variantAttributePairInputSchema).min(1).max(10),
        })
        .refine((item) => item.sellingPricePaise <= item.mrpPaise, {
          message: "sellingPricePaise cannot exceed mrpPaise.",
          path: ["sellingPricePaise"],
        }),
    )
    .min(1)
    .max(200),
});

export type GenerateVariantsBody = z.infer<typeof generateVariantsBodySchema>;

export const updateVariantBodySchema = z
  .strictObject({
    sku: z.string().trim().toUpperCase().min(2).max(64).optional(),
    barcode: z.string().trim().min(1).max(64).nullable().optional(),
    titleSuffix: z.string().trim().min(1).max(120).optional(),
    mrpPaise: paiseSchema.optional(),
    sellingPricePaise: paiseSchema.optional(),
    costPricePaise: paiseSchema.nullable().optional(),
    weightGrams: z.number().int().positive().max(50_000).optional(),
    lengthCm: z.number().int().positive().max(500).nullable().optional(),
    widthCm: z.number().int().positive().max(500).nullable().optional(),
    heightCm: z.number().int().positive().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "At least one field must be provided.",
      });
    }
    if (
      data.mrpPaise !== undefined &&
      data.sellingPricePaise !== undefined &&
      data.sellingPricePaise > data.mrpPaise
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["sellingPricePaise"],
        message: "sellingPricePaise cannot exceed mrpPaise.",
      });
    }
  });

export type UpdateVariantBody = z.infer<typeof updateVariantBodySchema>;

export const adminVariantAttributeValueSchema = z.strictObject({
  attributeId: uuidSchema,
  attributeCode: z.string(),
  attributeName: z.string(),
  attributeValueId: uuidSchema,
  valueCode: z.string(),
  label: z.string(),
  swatchHex: hexColorSchema.nullable(),
});

export const adminVariantDtoSchema = z.strictObject({
  id: uuidSchema,
  productId: uuidSchema,
  sku: z.string(),
  barcode: z.string().nullable(),
  combinationHash: z.string().length(64),
  titleSuffix: z.string(),
  mrpPaise: paiseSchema,
  sellingPricePaise: paiseSchema,
  costPricePaise: paiseSchema.nullable(),
  currency: currencyCodeSchema,
  weightGrams: z.number().int().positive(),
  lengthCm: z.number().int().positive().nullable(),
  widthCm: z.number().int().positive().nullable(),
  heightCm: z.number().int().positive().nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  attributeValues: z.array(adminVariantAttributeValueSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type AdminVariantDto = z.infer<typeof adminVariantDtoSchema>;

export const generateVariantsResponseSchema = z.strictObject({
  items: z.array(adminVariantDtoSchema),
});

export const adminProductSummarySchema = z.strictObject({
  id: uuidSchema,
  title: z.string(),
  slug: z.string(),
  status: productStatusSchema,
  baseMrpPaise: paiseSchema,
  baseSellingPricePaise: paiseSchema,
  currency: currencyCodeSchema,
  variantCount: z.number().int().nonnegative(),
  primaryImageUrl: z.string().nullable(),
  publishedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const adminProductsPageSchema = z.strictObject({
  items: z.array(adminProductSummarySchema),
  nextCursor: uuidSchema.nullable(),
});

export type AdminProductsPage = z.infer<typeof adminProductsPageSchema>;

export const adminProductDetailSchema = z.strictObject({
  id: uuidSchema,
  title: z.string(),
  slug: z.string(),
  subtitle: z.string().nullable(),
  description: z.string(),
  status: productStatusSchema,
  genderTarget: z.string().nullable(),
  fitType: z.string().nullable(),
  fabricComposition: z.string().nullable(),
  gsm: z.number().int().nullable(),
  washCare: z.string().nullable(),
  modelMeasurements: z.string().nullable(),
  genericName: z.string().nullable(),
  hsnCode: z.string().nullable(),
  countryOfOrigin: z.string(),
  manufacturerDetails: z.string().nullable(),
  netQuantity: z.string().nullable(),
  baseMrpPaise: paiseSchema,
  baseSellingPricePaise: paiseSchema,
  currency: currencyCodeSchema,
  isReturnable: z.boolean(),
  returnWindowDays: z.number().int().nullable(),
  sizeGuideId: uuidSchema.nullable(),
  categoryIds: z.array(uuidSchema),
  primaryCategoryId: uuidSchema.nullable(),
  collectionIds: z.array(uuidSchema),
  tagIds: z.array(uuidSchema),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  publishedAt: isoDateTimeSchema.nullable(),
  archivedAt: isoDateTimeSchema.nullable(),
  variants: z.array(adminVariantDtoSchema),
  media: z.array(productMediaItemSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type AdminProductDetail = z.infer<typeof adminProductDetailSchema>;

export const publishProductResponseSchema = z.strictObject({
  id: uuidSchema,
  status: z.literal("ACTIVE"),
  publishedAt: isoDateTimeSchema,
});

export const unpublishProductResponseSchema = z.strictObject({
  id: uuidSchema,
  status: z.literal("UNPUBLISHED"),
});

export const archiveProductResponseSchema = z.strictObject({
  id: uuidSchema,
  status: z.literal("ARCHIVED"),
  archivedAt: isoDateTimeSchema,
});

// =============================================================================
// Public Catalog & Search (NO costPricePaise or raw stock counts)
// =============================================================================

export const publicProductsQuerySchema = z
  .strictObject({
    category: slugSchema.optional(),
    collection: slugSchema.optional(),
    size: z.string().trim().min(1).max(40).optional(),
    color: z.string().trim().min(1).max(40).optional(),
    fit: z.string().trim().min(1).max(50).optional(),
    fabric: z.string().trim().min(1).max(80).optional(),
    minPrice: z.coerce.number().int().nonnegative().optional(),
    maxPrice: z.coerce.number().int().nonnegative().optional(),
    inStock: booleanQuerySchema.optional(),
    discount: booleanQuerySchema.optional(),
    sort: productSortSchema.default("newest"),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(24),
  })
  .refine(
    (data) =>
      data.minPrice === undefined || data.maxPrice === undefined || data.minPrice <= data.maxPrice,
    {
      message: "minPrice cannot exceed maxPrice.",
      path: ["minPrice"],
    },
  );

export type PublicProductsQuery = z.infer<typeof publicProductsQuerySchema>;

export const publicVariantAttributeValueSchema = z.strictObject({
  attributeCode: z.string(),
  attributeName: z.string(),
  displayType: attributeDisplayTypeSchema,
  valueId: uuidSchema,
  valueCode: z.string(),
  label: z.string(),
  swatchHex: hexColorSchema.nullable(),
});

export const publicProductVariantSchema = z.strictObject({
  id: uuidSchema,
  sku: z.string(),
  titleSuffix: z.string(),
  mrpPaise: paiseSchema,
  sellingPricePaise: paiseSchema,
  currency: currencyCodeSchema,
  discountPct: z.number().int().min(0).max(100),
  isActive: z.boolean(),
  stockStatus: stockStatusSchema,
  inStock: z.boolean(),
  weightGrams: z.number().int().positive(),
  sortOrder: z.number().int(),
  attributeValues: z.array(publicVariantAttributeValueSchema),
});

export type PublicProductVariant = z.infer<typeof publicProductVariantSchema>;

export const publicColorSwatchSchema = z.strictObject({
  valueId: uuidSchema,
  code: z.string(),
  label: z.string(),
  swatchHex: hexColorSchema.nullable(),
});

export const publicProductCardSchema = z.strictObject({
  id: uuidSchema,
  title: z.string(),
  slug: z.string(),
  subtitle: z.string().nullable(),
  baseMrpPaise: paiseSchema,
  baseSellingPricePaise: paiseSchema,
  currency: currencyCodeSchema,
  discountPct: z.number().int().min(0).max(100),
  stockStatus: stockStatusSchema,
  primaryImage: publicMediaItemSchema.nullable(),
  hoverImage: publicMediaItemSchema.nullable(),
  rackThumbnail: publicMediaItemSchema.nullable(),
  colorSwatches: z.array(publicColorSwatchSchema),
  availableSizes: z.array(z.string()),
  publishedAt: isoDateTimeSchema.nullable(),
});

export type PublicProductCard = z.infer<typeof publicProductCardSchema>;

export const publicProductsPageSchema = z.strictObject({
  items: z.array(publicProductCardSchema),
  page: z.number().int().min(1),
  limit: z.number().int().min(1).max(50),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type PublicProductsPage = z.infer<typeof publicProductsPageSchema>;

export const publicRelatedProductsResponseSchema = z.strictObject({
  items: z.array(publicProductCardSchema),
});

export const publicProductDetailSchema = z.strictObject({
  id: uuidSchema,
  title: z.string(),
  slug: z.string(),
  subtitle: z.string().nullable(),
  description: z.string(),
  genderTarget: z.string().nullable(),
  fitType: z.string().nullable(),
  fabricComposition: z.string().nullable(),
  gsm: z.number().int().nullable(),
  washCare: z.string().nullable(),
  modelMeasurements: z.string().nullable(),
  genericName: z.string().nullable(),
  hsnCode: z.string().nullable(),
  countryOfOrigin: z.string(),
  manufacturerDetails: z.string().nullable(),
  netQuantity: z.string().nullable(),
  baseMrpPaise: paiseSchema,
  baseSellingPricePaise: paiseSchema,
  currency: currencyCodeSchema,
  discountPct: z.number().int().min(0).max(100),
  isReturnable: z.boolean(),
  returnWindowDays: z.number().int().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  publishedAt: isoDateTimeSchema.nullable(),
  stockStatus: stockStatusSchema,
  categories: z.array(
    z.strictObject({
      id: uuidSchema,
      name: z.string(),
      slug: z.string(),
      isPrimary: z.boolean(),
    }),
  ),
  collections: z.array(
    z.strictObject({
      id: uuidSchema,
      name: z.string(),
      slug: z.string(),
    }),
  ),
  tags: z.array(
    z.strictObject({
      id: uuidSchema,
      name: z.string(),
      slug: z.string(),
    }),
  ),
  sizeGuide: sizeGuideDtoSchema.nullable(),
  variants: z.array(publicProductVariantSchema),
  media: z.array(publicMediaItemSchema),
  reviewsSummary: z.strictObject({
    averageRating: z.number().min(0).max(5).nullable(),
    totalCount: z.number().int().nonnegative(),
  }),
});

export type PublicProductDetail = z.infer<typeof publicProductDetailSchema>;

export const searchQuerySchema = z
  .strictObject({
    q: z.string().trim().min(1).max(120),
    category: slugSchema.optional(),
    collection: slugSchema.optional(),
    size: z.string().trim().min(1).max(40).optional(),
    color: z.string().trim().min(1).max(40).optional(),
    minPrice: z.coerce.number().int().nonnegative().optional(),
    maxPrice: z.coerce.number().int().nonnegative().optional(),
    inStock: booleanQuerySchema.optional(),
    sort: productSortSchema.default("newest"),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(24),
  })
  .refine(
    (data) =>
      data.minPrice === undefined || data.maxPrice === undefined || data.minPrice <= data.maxPrice,
    {
      message: "minPrice cannot exceed maxPrice.",
      path: ["minPrice"],
    },
  );

export type SearchQuery = z.infer<typeof searchQuerySchema>;

const facetCountSchema = z.strictObject({
  code: z.string(),
  label: z.string(),
  count: z.number().int().nonnegative(),
});

export const searchFacetsSchema = z.strictObject({
  categories: z.array(facetCountSchema),
  collections: z.array(facetCountSchema),
  colors: z.array(
    z.strictObject({
      code: z.string(),
      label: z.string(),
      swatchHex: hexColorSchema.nullable(),
      count: z.number().int().nonnegative(),
    }),
  ),
  sizes: z.array(facetCountSchema),
  priceRange: z.strictObject({
    minPaise: paiseSchema.nullable(),
    maxPaise: paiseSchema.nullable(),
  }),
});

export const searchResponseSchema = z.strictObject({
  query: z.string(),
  items: z.array(publicProductCardSchema),
  facets: searchFacetsSchema,
  page: z.number().int().min(1),
  limit: z.number().int().min(1).max(50),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type SearchResponse = z.infer<typeof searchResponseSchema>;

export const searchSuggestQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(80),
  limit: z.coerce.number().int().min(1).max(10).default(6),
});

export type SearchSuggestQuery = z.infer<typeof searchSuggestQuerySchema>;

export const searchSuggestResponseSchema = z.strictObject({
  products: z.array(
    z.strictObject({
      id: uuidSchema,
      title: z.string(),
      slug: z.string(),
      baseSellingPricePaise: paiseSchema,
      currency: currencyCodeSchema,
      primaryImageUrl: z.string().nullable(),
    }),
  ),
  categories: z.array(
    z.strictObject({
      id: uuidSchema,
      name: z.string(),
      slug: z.string(),
    }),
  ),
});

export type SearchSuggestResponse = z.infer<typeof searchSuggestResponseSchema>;

// =============================================================================
// CSV Import / Export
// =============================================================================

function isSafeStorageKey(value: string): boolean {
  if (
    value.length === 0 ||
    value.trim() !== value ||
    value.startsWith("/") ||
    value.includes("\\") ||
    value.includes("//")
  ) {
    return false;
  }
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return false;
    }
  }
  return value
    .split("/")
    .every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

export const CSV_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const CSV_IMPORT_ALLOWED_MIME_TYPES = ["text/csv"] as const;

export const presignCsvImportBodySchema = z.strictObject({
  originalFilename: z.string().trim().min(1).max(255),
  contentType: z.enum(CSV_IMPORT_ALLOWED_MIME_TYPES).default("text/csv"),
  sizeBytes: z.number().int().min(1).max(CSV_IMPORT_MAX_BYTES),
});

export type PresignCsvImportBody = z.infer<typeof presignCsvImportBodySchema>;

export const presignCsvImportResponseSchema = z.strictObject({
  storageKey: z.string().min(1).max(500),
  uploadUrl: httpUrlSchema,
  method: z.literal("PUT"),
  headers: z.strictObject({
    "Content-Type": z.string().min(1),
  }),
  expiresInSeconds: z.number().int().positive().max(300),
});

export type PresignCsvImportResponse = z.infer<typeof presignCsvImportResponseSchema>;

export const createCsvImportBodySchema = z.strictObject({
  storageKey: z.string().min(1).max(500).refine(isSafeStorageKey, {
    message:
      "storageKey must be a safe relative object key without traversal or control characters.",
  }),
  originalFilename: z.string().trim().min(1).max(255).optional(),
});

export type CreateCsvImportBody = z.infer<typeof createCsvImportBodySchema>;

export const importJobErrorSchema = z.strictObject({
  row: z.number().int().min(1),
  field: z.string().optional(),
  message: z.string(),
});

export const importJobDtoSchema = z.strictObject({
  id: uuidSchema,
  type: z.string(),
  status: importJobStatusSchema,
  originalFilename: z.string().nullable(),
  totalRows: z.number().int().nonnegative(),
  processedRows: z.number().int().nonnegative(),
  errorCount: z.number().int().nonnegative(),
  errorsJson: z.array(importJobErrorSchema).nullable(),
  requestedByStaffId: uuidSchema,
  startedAt: isoDateTimeSchema.nullable(),
  completedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type ImportJobDto = z.infer<typeof importJobDtoSchema>;

export const exportCsvQuerySchema = z.strictObject({
  status: productStatusSchema.optional(),
  categoryId: uuidSchema.optional(),
});

export type ExportCsvQuery = z.infer<typeof exportCsvQuerySchema>;
