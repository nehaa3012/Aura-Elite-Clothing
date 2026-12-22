import type {
  AdminProductDetail,
  AdminProductsPage,
  AdminProductsQuery,
  AdminVariantDto,
  CreateProductBody,
  GenerateVariantsBody,
  UpdateProductBody,
  UpdateVariantBody,
} from "@aura/contracts";
import type { Prisma } from "@aura/db";
import { checkPublishCompleteness, computeCombinationHash } from "@aura/domain";
import { generateUuidV7, toSafeInteger } from "@aura/utils";
import { AppError } from "../../errors/app-error.js";
import {
  type AdminAuditContext,
  dedupeIds,
  getPrismaUniqueFields,
  isPrismaUniqueViolation,
  resolveValidatedSlug,
} from "../admin/admin-helpers.js";
import { recordAudit } from "../audit/audit.service.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  createInventoryLevelsTx,
  createProductTx,
  createVariantWithRelationsTx,
  emitProductOutboxEventTx,
  findAttributeValuesByIdsTx,
  findConflictingVariantsTx,
  findDefaultWarehouseTx,
  findExistingCategoryIdsTx,
  findExistingCollectionIdsTx,
  findExistingTagIdsTx,
  findProductDetailById,
  findProductForPublishTx,
  findVariantByIdTx,
  findVariantsByIdsTx,
  listAdminProductsPage,
  lockProductRowTx,
  replaceProductCategoriesTx,
  replaceProductCollectionsTx,
  replaceProductTagsTx,
  setPrimaryProductCategoryTx,
  toAdminProductDetailDto,
  toAdminVariantDto,
  updateProductTx,
  updateVariantTx,
  verifySizeGuideExistsTx,
} from "./products.repository.js";

function assertAllExist(requested: string[], found: string[], label: string): void {
  const foundSet = new Set(found);
  const missing = requested.filter((id) => !foundSet.has(id));
  if (missing.length > 0) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: `Unknown ${label} ID(s).`,
      details: { missingIds: missing },
    });
  }
}

function toProductAuditSnapshot(dto: AdminProductDetail) {
  return {
    id: dto.id,
    title: dto.title,
    subtitle: dto.subtitle,
    slug: dto.slug,
    description: dto.description,
    genderTarget: dto.genderTarget,
    fitType: dto.fitType,
    fabricComposition: dto.fabricComposition,
    gsm: dto.gsm,
    washCare: dto.washCare,
    modelMeasurements: dto.modelMeasurements,
    genericName: dto.genericName,
    hsnCode: dto.hsnCode,
    countryOfOrigin: dto.countryOfOrigin,
    manufacturerDetails: dto.manufacturerDetails,
    netQuantity: dto.netQuantity,
    baseMrpPaise: dto.baseMrpPaise,
    baseSellingPricePaise: dto.baseSellingPricePaise,
    currency: dto.currency,
    isReturnable: dto.isReturnable,
    returnWindowDays: dto.returnWindowDays,
    sizeGuideId: dto.sizeGuideId,
    status: dto.status,
    seoTitle: dto.seoTitle,
    seoDescription: dto.seoDescription,
    categoryIds: dto.categoryIds,
    primaryCategoryId: dto.primaryCategoryId,
    collectionIds: dto.collectionIds,
    tagIds: dto.tagIds,
  };
}

export async function listAdminProducts(
  deps: StaffServiceDeps,
  query: AdminProductsQuery,
): Promise<AdminProductsPage> {
  return listAdminProductsPage(deps.prisma, query);
}

export async function getAdminProduct(
  deps: StaffServiceDeps,
  id: string,
): Promise<AdminProductDetail> {
  const row = await findProductDetailById(deps.prisma, id);
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Product not found.",
    });
  }
  return toAdminProductDetailDto(row);
}

export async function createProduct(
  deps: StaffServiceDeps,
  body: CreateProductBody,
  audit: AdminAuditContext,
): Promise<AdminProductDetail> {
  const slug = resolveValidatedSlug(body.slug, body.title, 220);
  const categoryIds = dedupeIds(
    body.categoryIds ?? (body.primaryCategoryId ? [body.primaryCategoryId] : []),
  );
  const primaryCategoryId = body.primaryCategoryId ?? null;
  if (primaryCategoryId !== null && !categoryIds.includes(primaryCategoryId)) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "primaryCategoryId must be included in categoryIds.",
    });
  }
  const collectionIds = dedupeIds(body.collectionIds ?? []);
  const tagIds = dedupeIds(body.tagIds ?? []);
  const id = generateUuidV7();

  try {
    return await deps.prisma.$transaction(async (tx) => {
      if (body.sizeGuideId) {
        const exists = await verifySizeGuideExistsTx(tx, body.sizeGuideId);
        if (!exists) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Size guide not found.",
          });
        }
      }

      if (categoryIds.length > 0) {
        assertAllExist(categoryIds, await findExistingCategoryIdsTx(tx, categoryIds), "category");
      }
      if (collectionIds.length > 0) {
        assertAllExist(
          collectionIds,
          await findExistingCollectionIdsTx(tx, collectionIds),
          "collection",
        );
      }
      if (tagIds.length > 0) {
        assertAllExist(tagIds, await findExistingTagIdsTx(tx, tagIds), "tag");
      }

      await createProductTx(tx, {
        id,
        title: body.title,
        slug,
        subtitle: body.subtitle ?? null,
        description: body.description,
        status: "DRAFT",
        genderTarget: body.genderTarget ?? null,
        fitType: body.fitType ?? null,
        fabricComposition: body.fabricComposition ?? null,
        gsm: body.gsm ?? null,
        washCare: body.washCare ?? null,
        modelMeasurements: body.modelMeasurements ?? null,
        genericName: body.genericName ?? null,
        hsnCode: body.hsnCode ?? null,
        countryOfOrigin: body.countryOfOrigin,
        manufacturerDetails: body.manufacturerDetails ?? null,
        netQuantity: body.netQuantity ?? null,
        baseMrpPaise: BigInt(body.baseMrpPaise),
        baseSellingPricePaise: BigInt(body.baseSellingPricePaise),
        currency: body.currency,
        isReturnable: body.isReturnable,
        returnWindowDays: body.returnWindowDays ?? null,
        sizeGuideId: body.sizeGuideId ?? null,
        seoTitle: body.seoTitle ?? null,
        seoDescription: body.seoDescription ?? null,
      });

      if (categoryIds.length > 0) {
        await replaceProductCategoriesTx(tx, id, categoryIds, primaryCategoryId);
      }
      if (collectionIds.length > 0) {
        await replaceProductCollectionsTx(tx, id, collectionIds);
      }
      if (tagIds.length > 0) {
        await replaceProductTagsTx(tx, id, tagIds);
      }

      const created = await findProductDetailById(tx, id);
      if (!created) {
        throw new Error("Created product could not be reloaded");
      }
      const dto = toAdminProductDetailDto(created);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "product.created",
        entityType: "product",
        entityId: id,
        after: toProductAuditSnapshot(dto),
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return dto;
    });
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A product with that slug already exists.",
      });
    }
    throw err;
  }
}

export async function updateProduct(
  deps: StaffServiceDeps,
  id: string,
  body: UpdateProductBody,
  audit: AdminAuditContext,
): Promise<AdminProductDetail> {
  try {
    return await deps.prisma.$transaction(async (tx) => {
      const locked = await lockProductRowTx(tx, id);
      if (!locked) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Product not found.",
        });
      }

      const existing = await findProductDetailById(tx, id);
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Product not found.",
        });
      }

      const effectiveBaseMrp =
        body.baseMrpPaise ?? toSafeInteger(existing.baseMrpPaise, "baseMrpPaise");
      const effectiveBaseSelling =
        body.baseSellingPricePaise ??
        toSafeInteger(existing.baseSellingPricePaise, "baseSellingPricePaise");
      if (effectiveBaseSelling > effectiveBaseMrp) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "baseSellingPricePaise cannot exceed baseMrpPaise.",
        });
      }

      if (body.sizeGuideId !== undefined && body.sizeGuideId !== null) {
        const exists = await verifySizeGuideExistsTx(tx, body.sizeGuideId);
        if (!exists) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Size guide not found.",
          });
        }
      }

      if (body.categoryIds !== undefined) {
        const categoryIds = dedupeIds(body.categoryIds);
        if (categoryIds.length > 0) {
          assertAllExist(categoryIds, await findExistingCategoryIdsTx(tx, categoryIds), "category");
        }
        const existingPrimary = existing.categories.find((c) => c.isPrimary)?.categoryId ?? null;
        const primaryCategoryId =
          body.primaryCategoryId !== undefined
            ? body.primaryCategoryId
            : existingPrimary && categoryIds.includes(existingPrimary)
              ? existingPrimary
              : null;

        if (primaryCategoryId !== null && !categoryIds.includes(primaryCategoryId)) {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "primaryCategoryId must be included in categoryIds.",
          });
        }
        await replaceProductCategoriesTx(tx, id, categoryIds, primaryCategoryId);
      } else if (body.primaryCategoryId !== undefined) {
        if (body.primaryCategoryId !== null) {
          const existingCatIds = new Set(existing.categories.map((c) => c.categoryId));
          if (!existingCatIds.has(body.primaryCategoryId)) {
            throw new AppError({
              statusCode: 400,
              code: "VALIDATION_ERROR",
              message: "primaryCategoryId must belong to the product's assigned categories.",
            });
          }
        }
        await setPrimaryProductCategoryTx(tx, id, body.primaryCategoryId);
      }

      if (body.collectionIds !== undefined) {
        const collectionIds = dedupeIds(body.collectionIds);
        if (collectionIds.length > 0) {
          assertAllExist(
            collectionIds,
            await findExistingCollectionIdsTx(tx, collectionIds),
            "collection",
          );
        }
        await replaceProductCollectionsTx(tx, id, collectionIds);
      }

      if (body.tagIds !== undefined) {
        const tagIds = dedupeIds(body.tagIds);
        if (tagIds.length > 0) {
          assertAllExist(tagIds, await findExistingTagIdsTx(tx, tagIds), "tag");
        }
        await replaceProductTagsTx(tx, id, tagIds);
      }

      const data: Prisma.ProductUncheckedUpdateInput = {};
      if (body.title !== undefined) data.title = body.title;
      if (body.slug !== undefined) data.slug = body.slug;
      if (body.subtitle !== undefined) data.subtitle = body.subtitle;
      if (body.description !== undefined) data.description = body.description;
      if (body.genderTarget !== undefined) data.genderTarget = body.genderTarget;
      if (body.fitType !== undefined) data.fitType = body.fitType;
      if (body.fabricComposition !== undefined) data.fabricComposition = body.fabricComposition;
      if (body.gsm !== undefined) data.gsm = body.gsm;
      if (body.washCare !== undefined) data.washCare = body.washCare;
      if (body.modelMeasurements !== undefined) data.modelMeasurements = body.modelMeasurements;
      if (body.genericName !== undefined) data.genericName = body.genericName;
      if (body.hsnCode !== undefined) data.hsnCode = body.hsnCode;
      if (body.countryOfOrigin !== undefined) data.countryOfOrigin = body.countryOfOrigin;
      if (body.manufacturerDetails !== undefined) {
        data.manufacturerDetails = body.manufacturerDetails;
      }
      if (body.netQuantity !== undefined) data.netQuantity = body.netQuantity;
      if (body.baseMrpPaise !== undefined) data.baseMrpPaise = BigInt(body.baseMrpPaise);
      if (body.baseSellingPricePaise !== undefined) {
        data.baseSellingPricePaise = BigInt(body.baseSellingPricePaise);
      }
      if (body.currency !== undefined) data.currency = body.currency;
      if (body.isReturnable !== undefined) data.isReturnable = body.isReturnable;
      if (body.returnWindowDays !== undefined) data.returnWindowDays = body.returnWindowDays;
      if (body.sizeGuideId !== undefined) data.sizeGuideId = body.sizeGuideId;
      if (body.seoTitle !== undefined) data.seoTitle = body.seoTitle;
      if (body.seoDescription !== undefined) data.seoDescription = body.seoDescription;

      if (Object.keys(data).length > 0) {
        await updateProductTx(tx, id, data);
      }

      if (existing.status === "ACTIVE") {
        await assertProductCompleteTx(tx, id);
      }

      const reloaded = await findProductDetailById(tx, id);
      if (!reloaded) {
        throw new Error("Updated product could not be reloaded");
      }

      const beforeDto = toAdminProductDetailDto(existing);
      const afterDto = toAdminProductDetailDto(reloaded);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "product.updated",
        entityType: "product",
        entityId: id,
        before: toProductAuditSnapshot(beforeDto),
        after: toProductAuditSnapshot(afterDto),
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return afterDto;
    });
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A product with that slug already exists.",
      });
    }
    throw err;
  }
}

export async function generateVariants(
  deps: StaffServiceDeps,
  productId: string,
  body: GenerateVariantsBody,
  audit: AdminAuditContext,
): Promise<AdminVariantDto[]> {
  const prepared: Array<{
    sku: string;
    barcode: string | null;
    combinationHash: string;
    titleSuffix: string;
    mrpPaise: number;
    sellingPricePaise: number;
    costPricePaise: number | null;
    weightGrams: number;
    lengthCm: number | null;
    widthCm: number | null;
    heightCm: number | null;
    sortOrder: number;
    attributeValues: Array<{ attributeId: string; attributeValueId: string }>;
  }> = [];

  const batchSkus = new Set<string>();
  const batchHashes = new Set<string>();
  const allAttributeValueIds = new Set<string>();

  for (const combo of body.combinations) {
    let combinationHash: string;
    try {
      combinationHash = computeCombinationHash(combo.attributeValues);
    } catch (err) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: err instanceof Error ? err.message : "Invalid variant attribute combination.",
      });
    }

    if (batchSkus.has(combo.sku)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: `Duplicate SKU in request: ${combo.sku}`,
      });
    }
    if (batchHashes.has(combinationHash)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: `Duplicate variant attribute combination in request for SKU ${combo.sku}.`,
      });
    }
    batchSkus.add(combo.sku);
    batchHashes.add(combinationHash);

    for (const pair of combo.attributeValues) {
      allAttributeValueIds.add(pair.attributeValueId);
    }

    prepared.push({
      sku: combo.sku,
      barcode: combo.barcode ?? null,
      combinationHash,
      titleSuffix: combo.titleSuffix,
      mrpPaise: combo.mrpPaise,
      sellingPricePaise: combo.sellingPricePaise,
      costPricePaise: combo.costPricePaise ?? null,
      weightGrams: combo.weightGrams,
      lengthCm: combo.lengthCm ?? null,
      widthCm: combo.widthCm ?? null,
      heightCm: combo.heightCm ?? null,
      sortOrder: combo.sortOrder,
      attributeValues: combo.attributeValues,
    });
  }

  try {
    return await deps.prisma.$transaction(async (tx) => {
      const product = await lockProductRowTx(tx, productId);
      if (!product) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Product not found.",
        });
      }

      // Guard 1: verify every submitted attributeValueId belongs to its paired attributeId.
      const dbValues = await findAttributeValuesByIdsTx(tx, [...allAttributeValueIds]);
      const valueToAttribute = new Map(dbValues.map((v) => [v.id, v.attributeId]));

      for (const combo of prepared) {
        for (const pair of combo.attributeValues) {
          const actualAttributeId = valueToAttribute.get(pair.attributeValueId);
          if (!actualAttributeId) {
            throw new AppError({
              statusCode: 400,
              code: "VALIDATION_ERROR",
              message: `Attribute value not found: ${pair.attributeValueId}`,
            });
          }
          if (actualAttributeId !== pair.attributeId) {
            throw new AppError({
              statusCode: 400,
              code: "VALIDATION_ERROR",
              message: `Attribute value ${pair.attributeValueId} does not belong to attribute ${pair.attributeId}.`,
            });
          }
        }
      }

      const conflicts = await findConflictingVariantsTx(
        tx,
        productId,
        prepared.map((c) => c.sku),
        prepared.map((c) => c.combinationHash),
      );
      if (conflicts.length > 0) {
        const hashSet = new Set(prepared.map((c) => c.combinationHash));
        const hasCombinationConflict = conflicts.some(
          (c) => c.productId === productId && hashSet.has(c.combinationHash),
        );
        throw new AppError({
          statusCode: 409,
          code: "CONFLICT",
          message: hasCombinationConflict
            ? "A variant with that attribute combination already exists for this product."
            : "A variant with that SKU already exists.",
        });
      }

      // Guard 2: fail fast if no default warehouse exists; initialize inventory_levels rows with 0 in the same tx.
      const defaultWarehouse = await findDefaultWarehouseTx(tx);
      if (!defaultWarehouse) {
        throw new AppError({
          statusCode: 409,
          code: "CONFLICT",
          message: "No default warehouse is configured for inventory initialization.",
        });
      }
      const createdVariantIds: string[] = [];
      const inventoryRows: Prisma.InventoryLevelCreateManyInput[] = [];

      for (const combo of prepared) {
        const variantId = generateUuidV7();
        createdVariantIds.push(variantId);

        await createVariantWithRelationsTx(
          tx,
          {
            id: variantId,
            productId,
            sku: combo.sku,
            barcode: combo.barcode,
            combinationHash: combo.combinationHash,
            titleSuffix: combo.titleSuffix,
            mrpPaise: BigInt(combo.mrpPaise),
            sellingPricePaise: BigInt(combo.sellingPricePaise),
            costPricePaise: combo.costPricePaise !== null ? BigInt(combo.costPricePaise) : null,
            currency: product.currency,
            weightGrams: combo.weightGrams,
            lengthCm: combo.lengthCm,
            widthCm: combo.widthCm,
            heightCm: combo.heightCm,
            isActive: true,
            sortOrder: combo.sortOrder,
          },
          combo.attributeValues,
        );

        inventoryRows.push({
          id: generateUuidV7(),
          warehouseId: defaultWarehouse.id,
          variantId,
          onHandSellable: 0,
          reserved: 0,
          damaged: 0,
        });
      }

      await createInventoryLevelsTx(tx, inventoryRows);

      const rows = await findVariantsByIdsTx(tx, createdVariantIds);
      const dtos = rows.map(toAdminVariantDto);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "product.variants_generated",
        entityType: "product",
        entityId: productId,
        after: {
          count: dtos.length,
          variantIds: createdVariantIds,
          skus: dtos.map((v) => v.sku),
          defaultWarehouseId: defaultWarehouse.id,
        },
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return dtos;
    });
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      const fields = getPrismaUniqueFields(err);
      const isCombination = fields.some(
        (f) => f.includes("combination_hash") || f.includes("combinationHash"),
      );
      const isSku = fields.some((f) => f.includes("sku"));
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: isCombination
          ? "A variant with that attribute combination already exists for this product."
          : isSku
            ? "A variant with that SKU already exists."
            : "A variant with that SKU or attribute combination already exists.",
      });
    }
    throw err;
  }
}

export async function updateVariant(
  deps: StaffServiceDeps,
  variantId: string,
  body: UpdateVariantBody,
  audit: AdminAuditContext,
): Promise<AdminVariantDto> {
  try {
    return await deps.prisma.$transaction(async (tx) => {
      const initial = await findVariantByIdTx(tx, variantId);
      if (!initial) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Variant not found.",
        });
      }

      // Lock the parent product row so concurrent variant price/active updates serialize cleanly.
      const lockedProduct = await lockProductRowTx(tx, initial.productId);
      const existing = (await findVariantByIdTx(tx, variantId)) ?? initial;

      const effectiveMrp = body.mrpPaise ?? toSafeInteger(existing.mrpPaise, "mrpPaise");
      const effectiveSelling =
        body.sellingPricePaise ?? toSafeInteger(existing.sellingPricePaise, "sellingPricePaise");
      if (effectiveSelling > effectiveMrp) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "sellingPricePaise cannot exceed mrpPaise.",
        });
      }

      const data: Prisma.ProductVariantUncheckedUpdateInput = {};
      if (body.sku !== undefined) data.sku = body.sku;
      if (body.barcode !== undefined) data.barcode = body.barcode;
      if (body.titleSuffix !== undefined) data.titleSuffix = body.titleSuffix;
      if (body.mrpPaise !== undefined) data.mrpPaise = BigInt(body.mrpPaise);
      if (body.sellingPricePaise !== undefined) {
        data.sellingPricePaise = BigInt(body.sellingPricePaise);
      }
      if (body.costPricePaise !== undefined) {
        data.costPricePaise = body.costPricePaise !== null ? BigInt(body.costPricePaise) : null;
      }
      if (body.weightGrams !== undefined) data.weightGrams = body.weightGrams;
      if (body.lengthCm !== undefined) data.lengthCm = body.lengthCm;
      if (body.widthCm !== undefined) data.widthCm = body.widthCm;
      if (body.heightCm !== undefined) data.heightCm = body.heightCm;
      if (body.isActive !== undefined) data.isActive = body.isActive;
      if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;

      const updated = await updateVariantTx(tx, variantId, data);

      if (lockedProduct?.status === "ACTIVE" && body.isActive === false) {
        await assertProductCompleteTx(tx, existing.productId);
      }

      const beforeDto = toAdminVariantDto(existing);
      const afterDto = toAdminVariantDto(updated);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "variant.updated",
        entityType: "product_variant",
        entityId: variantId,
        before: beforeDto,
        after: afterDto,
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return afterDto;
    });
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A variant with that SKU already exists.",
      });
    }
    throw err;
  }
}

export async function assertProductCompleteTx(tx: Prisma.TransactionClient, id: string) {
  const product = await findProductForPublishTx(tx, id);
  if (!product) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Product not found.",
    });
  }

  const check = checkPublishCompleteness({
    hsnCode: product.hsnCode,
    countryOfOrigin: product.countryOfOrigin,
    genericName: product.genericName,
    manufacturerDetails: product.manufacturerDetails,
    netQuantity: product.netQuantity,
    categoryCount: product.categories.length,
    variants: product.variants.map((v) => ({
      isActive: v.isActive,
      sku: v.sku,
      mrpPaise: toSafeInteger(v.mrpPaise, "mrpPaise"),
      sellingPricePaise: toSafeInteger(v.sellingPricePaise, "sellingPricePaise"),
    })),
    media: product.media.map((m) => ({
      role: m.role,
      assetType: m.mediaAsset.assetType,
      validationStatus: m.mediaAsset.validationStatus,
    })),
  });

  if (!check.ok) {
    throw new AppError({
      statusCode: 422,
      code: "PUBLISH_INCOMPLETE",
      message: "Product is missing required fields for publishing.",
      details: { missing: [...check.missing] },
    });
  }

  return product;
}

export async function publishProduct(
  deps: StaffServiceDeps,
  id: string,
  audit: AdminAuditContext,
): Promise<{ id: string; status: "ACTIVE"; publishedAt: string }> {
  return deps.prisma.$transaction(async (tx) => {
    const locked = await lockProductRowTx(tx, id);
    if (!locked) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Product not found.",
      });
    }

    if (locked.status === "ARCHIVED" || locked.status === "ACTIVE") {
      throw new AppError({
        statusCode: 409,
        code: "INVALID_STATE_TRANSITION",
        message: `Cannot publish product from status ${locked.status}.`,
      });
    }

    const product = await assertProductCompleteTx(tx, id);

    const publishedAt = product.publishedAt ?? new Date();
    await updateProductTx(tx, id, { status: "ACTIVE", publishedAt });

    await emitProductOutboxEventTx(tx, {
      id: generateUuidV7(),
      productId: product.id,
      slug: product.slug,
      eventType: "catalog.product.published",
      status: "ACTIVE",
    });

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "product.published",
      entityType: "product",
      entityId: product.id,
      before: { status: product.status },
      after: { status: "ACTIVE", publishedAt: publishedAt.toISOString() },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });

    return {
      id: product.id,
      status: "ACTIVE",
      publishedAt: publishedAt.toISOString(),
    };
  });
}

export async function unpublishProduct(
  deps: StaffServiceDeps,
  id: string,
  audit: AdminAuditContext,
): Promise<{ id: string; status: "UNPUBLISHED" }> {
  return deps.prisma.$transaction(async (tx) => {
    const locked = await lockProductRowTx(tx, id);
    if (!locked) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Product not found.",
      });
    }

    if (locked.status !== "ACTIVE") {
      throw new AppError({
        statusCode: 409,
        code: "INVALID_STATE_TRANSITION",
        message: `Cannot unpublish product from status ${locked.status}.`,
      });
    }

    await updateProductTx(tx, id, { status: "UNPUBLISHED" });

    await emitProductOutboxEventTx(tx, {
      id: generateUuidV7(),
      productId: locked.id,
      slug: locked.slug,
      eventType: "catalog.product.unpublished",
      status: "UNPUBLISHED",
    });

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "product.unpublished",
      entityType: "product",
      entityId: locked.id,
      before: { status: locked.status },
      after: { status: "UNPUBLISHED" },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });

    return {
      id: locked.id,
      status: "UNPUBLISHED",
    };
  });
}

export async function archiveProduct(
  deps: StaffServiceDeps,
  id: string,
  audit: AdminAuditContext,
): Promise<{ id: string; status: "ARCHIVED"; archivedAt: string }> {
  return deps.prisma.$transaction(async (tx) => {
    const locked = await lockProductRowTx(tx, id);
    if (!locked) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Product not found.",
      });
    }

    if (locked.status === "ARCHIVED") {
      throw new AppError({
        statusCode: 409,
        code: "INVALID_STATE_TRANSITION",
        message: "Product is already archived.",
      });
    }

    const archivedAt = new Date();
    await updateProductTx(tx, id, { status: "ARCHIVED", archivedAt });

    if (locked.status === "ACTIVE") {
      await emitProductOutboxEventTx(tx, {
        id: generateUuidV7(),
        productId: locked.id,
        slug: locked.slug,
        eventType: "catalog.product.unpublished",
        status: "ARCHIVED",
      });
    }

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "product.archived",
      entityType: "product",
      entityId: locked.id,
      before: { status: locked.status },
      after: { status: "ARCHIVED", archivedAt: archivedAt.toISOString() },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });

    return {
      id: locked.id,
      status: "ARCHIVED",
      archivedAt: archivedAt.toISOString(),
    };
  });
}
