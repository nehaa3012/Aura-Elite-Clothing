import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  InventoryMovementType,
  MediaAssetType,
  MediaValidationStatus,
  ProductMediaRole,
  StockBucket,
} from "@aura/db";
import { generateUuidV7 } from "@aura/utils";
import { createTestContext, type TestContext } from "./harness.js";

describe("Phase 3 catalog, media & inventory DB constraints", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function seedStaffUser(email = "ops@auraelite.local") {
    return ctx.prisma.staffUser.create({
      data: {
        id: generateUuidV7(),
        name: "Ops Admin",
        email,
        emailVerified: true,
        twoFactorEnabled: true,
      },
    });
  }

  async function seedProduct(overrides: { title?: string; slug?: string } = {}) {
    return ctx.prisma.product.create({
      data: {
        id: generateUuidV7(),
        title: overrides.title ?? "Unlined Linen Blazer",
        slug: overrides.slug ?? `linen-blazer-${generateUuidV7().slice(-6)}`,
        subtitle: "Breathable tailored summer layer",
        description: "Single-breasted blazer spun from European flax linen.",
        fabricComposition: "100% Linen",
        fitType: "Relaxed Tailored",
        genericName: "Blazer",
        baseMrpPaise: 1499900n,
        baseSellingPricePaise: 1299900n,
      },
    });
  }

  async function seedVariant(productId: string, sku = "AEC-BLZ-BLK-M", hashChar = "a") {
    return ctx.prisma.productVariant.create({
      data: {
        id: generateUuidV7(),
        productId,
        sku,
        combinationHash: hashChar.repeat(64),
        titleSuffix: "Obsidian Black / M",
        mrpPaise: 1499900n,
        sellingPricePaise: 1299900n,
        weightGrams: 550,
      },
    });
  }

  async function seedWarehouse(code = "BLR-01", isDefault = true) {
    return ctx.prisma.warehouse.create({
      data: {
        id: generateUuidV7(),
        code,
        name: `Warehouse ${code}`,
        stateCode: "KA",
        postalCode: "560001",
        addressJson: { line1: "1 MG Road", city: "Bengaluru" },
        isDefault,
      },
    });
  }

  async function seedMediaAsset(
    overrides: Partial<{
      assetType: MediaAssetType;
      sizeBytes: bigint;
      triangleCount: number | null;
      posterAssetId: string | null;
      validationStatus: MediaValidationStatus;
    }> = {},
  ) {
    const id = generateUuidV7();
    return ctx.prisma.mediaAsset.create({
      data: {
        id,
        storageKey: `uploads/pending/${id}`,
        assetType: overrides.assetType ?? MediaAssetType.IMAGE,
        mimeType:
          overrides.assetType === MediaAssetType.GLB_MODEL ? "model/gltf-binary" : "image/webp",
        sizeBytes: overrides.sizeBytes ?? 1024n,
        triangleCount: overrides.triangleCount ?? null,
        posterAssetId: overrides.posterAssetId ?? null,
        validationStatus: overrides.validationStatus ?? MediaValidationStatus.READY,
      },
    });
  }

  it("enforces price bounds on products and product_variants and non-negative cost_price_paise", async () => {
    await expect(
      ctx.prisma.product.create({
        data: {
          id: generateUuidV7(),
          title: "Bad Price Product",
          slug: "bad-price-product",
          baseMrpPaise: 100000n,
          baseSellingPricePaise: 150000n,
        },
      }),
    ).rejects.toThrow(/products_price_bounds_chk/);

    await expect(
      ctx.prisma.product.create({
        data: {
          id: generateUuidV7(),
          title: "Negative Price Product",
          slug: "negative-price-product",
          baseMrpPaise: 0n,
          baseSellingPricePaise: -1n,
        },
      }),
    ).rejects.toThrow(/products_price_bounds_chk/);

    const product = await seedProduct();

    await expect(
      ctx.prisma.productVariant.create({
        data: {
          id: generateUuidV7(),
          productId: product.id,
          sku: "BAD-PRICE-1",
          combinationHash: "1".repeat(64),
          titleSuffix: "Bad",
          mrpPaise: 50000n,
          sellingPricePaise: 60000n,
          weightGrams: 300,
        },
      }),
    ).rejects.toThrow(/product_variants_price_bounds_chk/);

    await expect(
      ctx.prisma.productVariant.create({
        data: {
          id: generateUuidV7(),
          productId: product.id,
          sku: "NEG-PRICE-1",
          combinationHash: "2".repeat(64),
          titleSuffix: "Negative",
          mrpPaise: 0n,
          sellingPricePaise: -10n,
          weightGrams: 300,
        },
      }),
    ).rejects.toThrow(/product_variants_price_bounds_chk/);

    await expect(
      ctx.prisma.productVariant.create({
        data: {
          id: generateUuidV7(),
          productId: product.id,
          sku: "NEG-COST-1",
          combinationHash: "3".repeat(64),
          titleSuffix: "Negative Cost",
          mrpPaise: 100000n,
          sellingPricePaise: 80000n,
          costPricePaise: -1n,
          weightGrams: 300,
        },
      }),
    ).rejects.toThrow(/product_variants_cost_price_non_neg_chk/);

    const zeroCost = await ctx.prisma.productVariant.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        sku: "ZERO-COST-1",
        combinationHash: "4".repeat(64),
        titleSuffix: "Zero Cost",
        mrpPaise: 100000n,
        sellingPricePaise: 100000n,
        costPricePaise: 0n,
        weightGrams: 300,
      },
    });
    expect(zeroCost.costPricePaise).toBe(0n);
  });

  it("enforces unique sku and unique (product_id, combination_hash) on product_variants", async () => {
    const product = await seedProduct();
    await seedVariant(product.id, "DUP-SKU-1", "a");

    await expect(seedVariant(product.id, "DUP-SKU-1", "b")).rejects.toThrow(/P2002|unique/i);
    await expect(seedVariant(product.id, "DUP-SKU-2", "a")).rejects.toThrow(/P2002|unique/i);
  });

  it("enforces single default warehouse via partial unique index", async () => {
    await seedWarehouse("BLR-01", true);
    await seedWarehouse("MUM-01", false);
    await seedWarehouse("DEL-01", false);

    await expect(seedWarehouse("HYD-01", true)).rejects.toThrow(
      /warehouses_single_default_idx|P2002|unique/i,
    );
  });

  it("enforces inventory_levels bounds, uniqueness, and inventory_reservations positive quantity", async () => {
    const product = await seedProduct();
    const variant = await seedVariant(product.id);
    const warehouse = await seedWarehouse();

    const level = await ctx.prisma.inventoryLevel.create({
      data: {
        id: generateUuidV7(),
        warehouseId: warehouse.id,
        variantId: variant.id,
        onHandSellable: 5,
        reserved: 5,
        damaged: 0,
      },
    });
    expect(level.onHandSellable).toBe(5);

    await expect(
      ctx.prisma.inventoryLevel.create({
        data: {
          id: generateUuidV7(),
          warehouseId: warehouse.id,
          variantId: variant.id,
          onHandSellable: 1,
        },
      }),
    ).rejects.toThrow(/P2002|unique/i);

    for (const bad of [
      { onHandSellable: -1, reserved: 0, damaged: 0 },
      { onHandSellable: 1, reserved: -1, damaged: 0 },
      { onHandSellable: 1, reserved: 0, damaged: -1 },
      { onHandSellable: 3, reserved: 4, damaged: 0 },
    ]) {
      await expect(
        ctx.prisma.inventoryLevel.update({
          where: { id: level.id },
          data: bad,
        }),
      ).rejects.toThrow(/inventory_levels_bounds_chk/);
    }

    const expiresAt = new Date(Date.now() + 15 * 60_000);
    await expect(
      ctx.prisma.inventoryReservation.create({
        data: {
          id: generateUuidV7(),
          inventoryLevelId: level.id,
          orderId: generateUuidV7(),
          quantity: 0,
          expiresAt,
        },
      }),
    ).rejects.toThrow(/inventory_reservations_quantity_pos_chk/);

    await expect(
      ctx.prisma.inventoryReservation.create({
        data: {
          id: generateUuidV7(),
          inventoryLevelId: level.id,
          orderId: generateUuidV7(),
          quantity: -2,
          expiresAt,
        },
      }),
    ).rejects.toThrow(/inventory_reservations_quantity_pos_chk/);

    const validRes = await ctx.prisma.inventoryReservation.create({
      data: {
        id: generateUuidV7(),
        inventoryLevelId: level.id,
        orderId: generateUuidV7(),
        quantity: 2,
        expiresAt,
      },
    });
    expect(validRes.quantity).toBe(2);
  });

  it("enforces media_assets size_bytes > 0, triangle_count >= 0, and poster_asset_id ON DELETE RESTRICT", async () => {
    await expect(seedMediaAsset({ sizeBytes: 0n })).rejects.toThrow(
      /media_assets_size_bytes_pos_chk/,
    );
    await expect(seedMediaAsset({ sizeBytes: -5n })).rejects.toThrow(
      /media_assets_size_bytes_pos_chk/,
    );
    await expect(
      seedMediaAsset({ assetType: MediaAssetType.GLB_MODEL, triangleCount: -1 }),
    ).rejects.toThrow(/media_assets_triangle_count_non_neg_chk/);

    const poster = await seedMediaAsset({ assetType: MediaAssetType.IMAGE });
    const glb = await seedMediaAsset({
      assetType: MediaAssetType.GLB_MODEL,
      triangleCount: 0,
      posterAssetId: poster.id,
    });
    expect(glb.posterAssetId).toBe(poster.id);

    await expect(ctx.prisma.mediaAsset.delete({ where: { id: poster.id } })).rejects.toThrow(
      /media_assets_poster_asset_id_fkey|P2003|foreign key/i,
    );
  });

  it("enforces NULLS NOT DISTINCT primary uniqueness on product_media", async () => {
    const product = await seedProduct();
    const colorAttr = await ctx.prisma.attribute.create({
      data: {
        id: generateUuidV7(),
        code: "color",
        name: "Color",
        displayType: "SWATCH",
      },
    });
    const obsidian = await ctx.prisma.attributeValue.create({
      data: {
        id: generateUuidV7(),
        attributeId: colorAttr.id,
        code: "obsidian-black",
        label: "Obsidian Black",
        swatchHex: "#0B0B0C",
      },
    });
    const bone = await ctx.prisma.attributeValue.create({
      data: {
        id: generateUuidV7(),
        attributeId: colorAttr.id,
        code: "bone",
        label: "Bone",
        swatchHex: "#EFEAE1",
      },
    });
    const asset1 = await seedMediaAsset();
    const asset2 = await seedMediaAsset();

    // Product-level (colorAttributeValueId = NULL) primary allowed once
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        colorAttributeValueId: null,
        mediaAssetId: asset1.id,
        role: ProductMediaRole.GALLERY_PRIMARY,
        isPrimary: true,
      },
    });

    await expect(
      ctx.prisma.productMedia.create({
        data: {
          id: generateUuidV7(),
          productId: product.id,
          colorAttributeValueId: null,
          mediaAssetId: asset2.id,
          role: ProductMediaRole.GALLERY_PRIMARY,
          isPrimary: true,
        },
      }),
    ).rejects.toThrow(/product_media_single_primary_idx|P2002|unique/i);

    // Multiple non-primary rows allowed even with NULL color
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        colorAttributeValueId: null,
        mediaAssetId: asset2.id,
        role: ProductMediaRole.GALLERY_PRIMARY,
        isPrimary: false,
      },
    });

    // Different colors can each have their own primary
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        colorAttributeValueId: obsidian.id,
        mediaAssetId: asset1.id,
        role: ProductMediaRole.GALLERY_PRIMARY,
        isPrimary: true,
      },
    });
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        colorAttributeValueId: bone.id,
        mediaAssetId: asset2.id,
        role: ProductMediaRole.GALLERY_PRIMARY,
        isPrimary: true,
      },
    });

    // Duplicate non-null color primary rejected
    await expect(
      ctx.prisma.productMedia.create({
        data: {
          id: generateUuidV7(),
          productId: product.id,
          colorAttributeValueId: obsidian.id,
          mediaAssetId: asset2.id,
          role: ProductMediaRole.GALLERY_PRIMARY,
          isPrimary: true,
        },
      }),
    ).rejects.toThrow(/product_media_single_primary_idx|P2002|unique/i);

    // Same color, different role allowed
    await ctx.prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: product.id,
        colorAttributeValueId: obsidian.id,
        mediaAssetId: asset1.id,
        role: ProductMediaRole.RACK_THUMBNAIL,
        isPrimary: true,
      },
    });
  });

  it("enforces staff_users FK RESTRICT and append-only trigger on inventory_movements", async () => {
    const staffMovement = await seedStaffUser("mover@auraelite.local");
    const staffAdjust = await seedStaffUser("adjuster@auraelite.local");
    const staffImport = await seedStaffUser("importer@auraelite.local");
    const product = await seedProduct();
    const variant = await seedVariant(product.id);
    const warehouse = await seedWarehouse();
    const level = await ctx.prisma.inventoryLevel.create({
      data: {
        id: generateUuidV7(),
        warehouseId: warehouse.id,
        variantId: variant.id,
        onHandSellable: 10,
      },
    });

    // Nullable actor_staff_id allowed for system/worker movements
    const systemMovement = await ctx.prisma.inventoryMovement.create({
      data: {
        id: generateUuidV7(),
        inventoryLevelId: level.id,
        movementType: InventoryMovementType.RELEASE,
        quantityDelta: 0,
        reservedDelta: -1,
        referenceType: "reservation_expiry",
        referenceId: generateUuidV7(),
        actorStaffId: null,
      },
    });
    expect(systemMovement.actorStaffId).toBeNull();

    const movement = await ctx.prisma.inventoryMovement.create({
      data: {
        id: generateUuidV7(),
        inventoryLevelId: level.id,
        movementType: InventoryMovementType.RECEIVE,
        quantityDelta: 10,
        referenceType: "stock_receipt",
        referenceId: generateUuidV7(),
        actorStaffId: staffMovement.id,
      },
    });

    await ctx.prisma.stockAdjustment.create({
      data: {
        id: generateUuidV7(),
        inventoryLevelId: level.id,
        delta: 2,
        bucket: StockBucket.SELLABLE,
        reasonCode: "CYCLE_COUNT",
        approvedByStaffId: staffAdjust.id,
      },
    });

    await ctx.prisma.importJob.create({
      data: {
        id: generateUuidV7(),
        type: "CATALOG_CSV",
        storageKey: "uploads/pending/import.csv",
        requestedByStaffId: staffImport.id,
      },
    });

    // Append-only trigger blocks UPDATE and DELETE
    await expect(
      ctx.prisma.inventoryMovement.update({
        where: { id: movement.id },
        data: { reason: "tampered" },
      }),
    ).rejects.toThrow(/inventory_movements is append-only/);

    await expect(
      ctx.prisma.inventoryMovement.delete({ where: { id: movement.id } }),
    ).rejects.toThrow(/inventory_movements is append-only/);

    // staff_users FK ON DELETE RESTRICT
    await expect(ctx.prisma.staffUser.delete({ where: { id: staffMovement.id } })).rejects.toThrow(
      /inventory_movements_actor_staff_id_fkey|P2003|foreign key/i,
    );
    await expect(ctx.prisma.staffUser.delete({ where: { id: staffAdjust.id } })).rejects.toThrow(
      /stock_adjustments_approved_by_staff_id_fkey|P2003|foreign key/i,
    );
    await expect(ctx.prisma.staffUser.delete({ where: { id: staffImport.id } })).rejects.toThrow(
      /import_jobs_requested_by_staff_id_fkey|P2003|foreign key/i,
    );
  });

  it("populates search_vector via trigger, supports pg_trgm similarity, and creates required indexes", async () => {
    const product = await seedProduct({
      title: "Unlined Linen Blazer",
      slug: "unlined-linen-blazer",
    });

    const ftsMatches = await ctx.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM products
      WHERE search_vector @@ to_tsquery('english', 'linen & blazer')
    `;
    expect(ftsMatches.map((r) => r.id)).toContain(product.id);

    await ctx.prisma.product.update({
      where: { id: product.id },
      data: { title: "Double-Breasted Cashmere Overcoat" },
    });

    const updatedMatches = await ctx.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM products
      WHERE search_vector @@ to_tsquery('english', 'cashmere & overcoat')
    `;
    expect(updatedMatches.map((r) => r.id)).toContain(product.id);

    const trgmMatches = await ctx.prisma.$queryRaw<Array<{ id: string; sim: number }>>`
      SELECT id, similarity(title, 'cashmer ovrcoat')::float8 AS sim
      FROM products
      WHERE id = ${product.id}::uuid
    `;
    expect(trgmMatches[0]?.sim).toBeGreaterThan(0.3);

    const indexes = await ctx.prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'products_search_vector_gin_idx',
          'products_title_trgm_idx',
          'warehouses_single_default_idx',
          'product_media_single_primary_idx',
          'inventory_reservations_active_expires_idx'
        )
    `;
    expect(indexes.map((i) => i.indexname).sort()).toEqual([
      "inventory_reservations_active_expires_idx",
      "product_media_single_primary_idx",
      "products_search_vector_gin_idx",
      "products_title_trgm_idx",
      "warehouses_single_default_idx",
    ]);
  });
});
