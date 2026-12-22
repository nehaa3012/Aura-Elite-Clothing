import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadApiEnv } from "@aura/config";
import {
  inventoryLevelsPageSchema,
  inventoryMovementsPageSchema,
  stockAdjustmentDtoSchema,
  warehousesResponseSchema,
} from "@aura/contracts";
import { computeCombinationHash } from "@aura/domain";
import { createLogger } from "@aura/logger";
import { generateUuidV7 } from "@aura/utils";
import { createApp } from "../src/app.js";
import { createStaffAuth } from "../src/modules/auth/staff-auth.js";
import { ADMIN_ORIGIN, OUTBOX_KEY, createActiveAdmin } from "./admin-test-helpers.js";
import { createTestContext, type TestContext } from "./harness.js";

const silentLogger = createLogger({
  service: "api-inventory-ledger-test",
  env: "test",
  level: "silent",
});

describe("admin authoritative inventory ledger API", () => {
  let ctx: TestContext;
  let adminDeps: {
    env: ReturnType<typeof loadApiEnv>;
    prisma: TestContext["prisma"];
    redis: TestContext["redis"];
    logger: typeof silentLogger;
    staffAuth: ReturnType<typeof createStaffAuth>;
  };
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    ctx = await createTestContext();
    const env = loadApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL: process.env["TEST_DATABASE_URL"],
      REDIS_URL: process.env["TEST_REDIS_URL"],
      CUSTOMER_AUTH_SECRET: "a".repeat(32),
      STAFF_AUTH_SECRET: `1:${"b".repeat(32)}`,
      OUTBOX_ENCRYPTION_KEY: OUTBOX_KEY,
      REVALIDATION_SECRET: "d".repeat(32),
      S3_REGION: "auto",
      S3_BUCKET: "aura-elite-media",
      S3_PRIVATE_BUCKET: "aura-elite-private",
      S3_ACCESS_KEY: "test-access-key",
      S3_SECRET_KEY: "test-secret-key",
      S3_PUBLIC_BASE_URL: "http://localhost:9000/aura-elite-media",
      STOREFRONT_URL: "http://localhost:3000",
      ADMIN_URL: ADMIN_ORIGIN,
      API_URL: "http://localhost:4000",
    });
    const staffAuth = createStaffAuth({
      env,
      prisma: ctx.prisma,
      redis: ctx.redis,
      logger: silentLogger,
    });
    adminDeps = { env, prisma: ctx.prisma, redis: ctx.redis, logger: silentLogger, staffAuth };
    app = createApp({
      env,
      logger: silentLogger,
      staffAuth,
      adminDeps,
      healthChecks: { pingDatabase: async () => {}, pingRedis: async () => {} },
    });
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function seedWarehouseAndVariant(options?: {
    createLevel?: boolean;
    onHandSellable?: number;
    reserved?: number;
    damaged?: number;
    lowStockThreshold?: number;
    sku?: string;
  }) {
    const warehouseId = generateUuidV7();
    const attributeId = generateUuidV7();
    const valueId = generateUuidV7();
    const productId = generateUuidV7();
    const variantId = generateUuidV7();
    const sku = options?.sku ?? `AEC-INV-${variantId.slice(-6).toUpperCase()}`;

    await ctx.prisma.warehouse.create({
      data: {
        id: warehouseId,
        code: `WH-${warehouseId.slice(-6).toUpperCase()}`,
        name: "Mumbai Main Warehouse",
        stateCode: "MH",
        postalCode: "400001",
        addressJson: { line1: "Lower Parel", city: "Mumbai" },
        isDefault: true,
        isActive: true,
      },
    });

    await ctx.prisma.attribute.create({
      data: {
        id: attributeId,
        code: `size-${attributeId.slice(-4)}`,
        name: "Size",
        displayType: "SIZE_BUTTON",
      },
    });

    await ctx.prisma.attributeValue.create({
      data: {
        id: valueId,
        attributeId,
        code: "m",
        label: "M",
      },
    });

    await ctx.prisma.product.create({
      data: {
        id: productId,
        title: "Unlined Linen Blazer",
        slug: `linen-blazer-${productId.slice(-6)}`,
        description: "Breathable linen tailoring.",
        baseMrpPaise: 999900n,
        baseSellingPricePaise: 799900n,
        currency: "INR",
      },
    });

    await ctx.prisma.productVariant.create({
      data: {
        id: variantId,
        productId,
        sku,
        combinationHash: computeCombinationHash([{ attributeId, attributeValueId: valueId }]),
        titleSuffix: "M",
        mrpPaise: 999900n,
        sellingPricePaise: 799900n,
        weightGrams: 550,
        attributeValues: {
          create: {
            attributeId,
            attributeValueId: valueId,
          },
        },
      },
    });

    let levelId: string | null = null;
    if (options?.createLevel !== false) {
      levelId = generateUuidV7();
      await ctx.prisma.inventoryLevel.create({
        data: {
          id: levelId,
          warehouseId,
          variantId,
          onHandSellable: options?.onHandSellable ?? 0,
          reserved: options?.reserved ?? 0,
          damaged: options?.damaged ?? 0,
          lowStockThreshold: options?.lowStockThreshold ?? 5,
        },
      });
    }

    return { warehouseId, productId, variantId, sku, levelId };
  }

  it("requires recent MFA step-up for POST /admin/inventory/adjustments", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "ops@aura.in" });
    const { warehouseId, variantId } = await seedWarehouseAndVariant({ onHandSellable: 10 });

    // Expire mfaVerifiedAt past 15 minutes
    await ctx.prisma.staffSession.updateMany({
      where: { userId: admin.id },
      data: { mfaVerifiedAt: new Date(Date.now() - 20 * 60 * 1000) },
    });

    const res = await request(app)
      .post("/api/v1/admin/inventory/adjustments")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        warehouseId,
        variantId,
        delta: 2,
        bucket: "SELLABLE",
        reasonCode: "CYCLE_COUNT",
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("MFA_STEP_UP_REQUIRED");
  });

  it("rejects client-supplied approvedByStaffId in adjustment payload", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "ops2@aura.in" });
    const { warehouseId, variantId } = await seedWarehouseAndVariant({ onHandSellable: 10 });

    const res = await request(app)
      .post("/api/v1/admin/inventory/adjustments")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        warehouseId,
        variantId,
        delta: 2,
        bucket: "SELLABLE",
        reasonCode: "CYCLE_COUNT",
        approvedByStaffId: generateUuidV7(),
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("defensively upserts inventory_levels when adjusting a variant with no existing level row", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "upsert@aura.in" });
    const { warehouseId, variantId } = await seedWarehouseAndVariant({ createLevel: false });

    const res = await request(app)
      .post("/api/v1/admin/inventory/adjustments")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        warehouseId,
        variantId,
        delta: 7,
        bucket: "SELLABLE",
        reasonCode: "INITIAL_RECEIPT",
        note: "Opening stock batch",
      });

    expect(res.status).toBe(200);
    const dto = stockAdjustmentDtoSchema.parse(res.body);
    expect(dto.approvedByStaffId).toBe(admin.id);
    expect(dto.onHandSellable).toBe(7);
    expect(dto.reserved).toBe(0);
    expect(dto.available).toBe(7);
    expect(dto.damaged).toBe(0);
    expect(dto.version).toBe(2);

    const movement = await ctx.prisma.inventoryMovement.findUniqueOrThrow({
      where: { id: dto.movementId },
    });
    expect(movement.actorStaffId).toBe(admin.id);
    expect(movement.movementType).toBe("ADJUSTMENT_IN");
    expect(movement.quantityDelta).toBe(7);
    expect(movement.damagedDelta).toBe(0);
    expect(movement.referenceType).toBe("STOCK_ADJUSTMENT");
    expect(movement.referenceId).toBe(dto.id);

    const audit = await ctx.prisma.auditLog.findFirstOrThrow({
      where: { entityType: "inventory_level", entityId: dto.inventoryLevelId },
    });
    expect(audit.actorStaffId).toBe(admin.id);
    expect(audit.action).toBe("inventory.adjusted");
  });

  it("serializes concurrent -4 adjustments on on_hand_sellable=6, reserved=2 to exactly one 200 and one 409", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "race@aura.in" });
    const { warehouseId, variantId, levelId } = await seedWarehouseAndVariant({
      onHandSellable: 6,
      reserved: 2,
    });

    const payload = {
      warehouseId,
      variantId,
      delta: -4,
      bucket: "SELLABLE",
      reasonCode: "SHRINKAGE",
      note: "Audit reconciliation",
    };

    const [resA, resB] = await Promise.all([
      request(app)
        .post("/api/v1/admin/inventory/adjustments")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie)
        .send(payload),
      request(app)
        .post("/api/v1/admin/inventory/adjustments")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie)
        .send(payload),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const failed = resA.status === 409 ? resA : resB;
    expect(failed.body.error.code).toBe("INSUFFICIENT_STOCK");

    const succeeded = resA.status === 200 ? resA : resB;
    const dto = stockAdjustmentDtoSchema.parse(succeeded.body);
    expect(dto.approvedByStaffId).toBe(admin.id);
    expect(dto.onHandSellable).toBe(2);
    expect(dto.reserved).toBe(2);
    expect(dto.available).toBe(0);

    const level = await ctx.prisma.inventoryLevel.findUniqueOrThrow({ where: { id: levelId! } });
    expect(level.onHandSellable).toBe(2);
    expect(level.reserved).toBe(2);

    const adjustments = await ctx.prisma.stockAdjustment.findMany({
      where: { inventoryLevelId: levelId! },
    });
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]?.approvedByStaffId).toBe(admin.id);

    const movements = await ctx.prisma.inventoryMovement.findMany({
      where: { inventoryLevelId: levelId! },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]?.actorStaffId).toBe(admin.id);
    expect(movements[0]?.movementType).toBe("ADJUSTMENT_OUT");
    expect(movements[0]?.quantityDelta).toBe(-4);
  });

  it("rejects DAMAGED negative adjustment below 0 with 409 INSUFFICIENT_STOCK", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "damaged@aura.in" });
    const { warehouseId, variantId, levelId } = await seedWarehouseAndVariant({
      onHandSellable: 5,
      damaged: 1,
    });

    const res = await request(app)
      .post("/api/v1/admin/inventory/adjustments")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        warehouseId,
        variantId,
        delta: -2,
        bucket: "DAMAGED",
        reasonCode: "DAMAGE_WRITE_OFF",
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");

    const level = await ctx.prisma.inventoryLevel.findUniqueOrThrow({ where: { id: levelId! } });
    expect(level.damaged).toBe(1);
  });

  it("lists warehouses, filters low-stock SKU levels, and cursor-paginates movements newest first", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "ledger@aura.in" });
    const { warehouseId, variantId, levelId } = await seedWarehouseAndVariant({
      onHandSellable: 6,
      reserved: 2,
      lowStockThreshold: 5,
      sku: "AEC-LOW-001",
    });

    const whRes = await request(app)
      .get("/api/v1/admin/inventory/warehouses")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(whRes.status).toBe(200);
    const warehouses = warehousesResponseSchema.parse(whRes.body);
    expect(warehouses.items).toHaveLength(1);
    expect(warehouses.items[0]?.id).toBe(warehouseId);

    const lowRes = await request(app)
      .get(`/api/v1/admin/inventory?warehouseId=${warehouseId}&lowStockOnly=true&q=AEC-LOW`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(lowRes.status).toBe(200);
    const levels = inventoryLevelsPageSchema.parse(lowRes.body);
    expect(levels.items).toHaveLength(1);
    expect(levels.items[0]?.available).toBe(4);
    expect(levels.items[0]?.isLowStock).toBe(true);

    // Perform 3 sequential adjustments to generate 3 movements
    const movementIds: string[] = [];
    for (const delta of [3, -1, 2]) {
      const adj = await request(app)
        .post("/api/v1/admin/inventory/adjustments")
        .set("Origin", ADMIN_ORIGIN)
        .set("Cookie", admin.cookie)
        .send({
          warehouseId,
          variantId,
          delta,
          bucket: "SELLABLE",
          reasonCode: delta > 0 ? "RESTOCK" : "SHRINKAGE",
        });
      expect(adj.status).toBe(200);
      movementIds.push(adj.body.movementId as string);
    }

    const page1Res = await request(app)
      .get(`/api/v1/admin/inventory/${levelId}/movements?limit=2`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(page1Res.status).toBe(200);
    const page1 = inventoryMovementsPageSchema.parse(page1Res.body);
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).toBeTruthy();
    expect(page1.items.map((m) => m.id)).toEqual([movementIds[2], movementIds[1]]);

    const page2Res = await request(app)
      .get(`/api/v1/admin/inventory/${levelId}/movements?limit=2&cursor=${page1.nextCursor}`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(page2Res.status).toBe(200);
    const page2 = inventoryMovementsPageSchema.parse(page2Res.body);
    expect(page2.items).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();
    expect(page2.items[0]?.id).toBe(movementIds[0]);
    expect(page2.items[0]?.actorStaffId).toBe(admin.id);
  });

  it("returns 404 when adjusting unknown warehouse or variant or listing movements for unknown level", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "missing@aura.in" });
    const { warehouseId } = await seedWarehouseAndVariant();

    const adjMissingVar = await request(app)
      .post("/api/v1/admin/inventory/adjustments")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        warehouseId,
        variantId: generateUuidV7(),
        delta: 1,
        bucket: "SELLABLE",
        reasonCode: "RESTOCK",
      });
    expect(adjMissingVar.status).toBe(404);

    const movMissing = await request(app)
      .get(`/api/v1/admin/inventory/${generateUuidV7()}/movements`)
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(movMissing.status).toBe(404);
  });

  it("rejects stock adjustments that would overflow PostgreSQL INT4", async () => {
    const admin = await createActiveAdmin(ctx, adminDeps, app, { email: "overflow@aura.in" });
    const { warehouseId, variantId } = await seedWarehouseAndVariant({ onHandSellable: 10 });

    const res = await request(app)
      .post("/api/v1/admin/inventory/adjustments")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", admin.cookie)
      .send({
        warehouseId,
        variantId,
        delta: 2_147_483_640,
        bucket: "SELLABLE",
        reasonCode: "RESTOCK",
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
