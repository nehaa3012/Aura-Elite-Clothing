import type {
  InventoryLevelDto,
  InventoryLevelsPage,
  InventoryMovementDto,
  InventoryMovementsPage,
  InventoryMovementsQuery,
  InventoryQuery,
  WarehouseDto,
} from "@aura/contracts";
import { Prisma, type InventoryMovementType, type PrismaClient } from "@aura/db";

const WAREHOUSE_SELECT = {
  id: true,
  code: true,
  name: true,
  stateCode: true,
  postalCode: true,
  addressJson: true,
  isDefault: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.WarehouseSelect;

const INVENTORY_LEVEL_SELECT = {
  id: true,
  warehouseId: true,
  variantId: true,
  onHandSellable: true,
  reserved: true,
  damaged: true,
  lowStockThreshold: true,
  version: true,
  updatedAt: true,
  warehouse: {
    select: { code: true },
  },
  variant: {
    select: {
      sku: true,
      titleSuffix: true,
      productId: true,
      product: {
        select: { title: true },
      },
    },
  },
} satisfies Prisma.InventoryLevelSelect;

export interface LockedInventoryLevelRow {
  id: string;
  warehouseId: string;
  variantId: string;
  onHandSellable: number;
  reserved: number;
  damaged: number;
  lowStockThreshold: number;
  version: number;
}

type WarehouseRow = Prisma.WarehouseGetPayload<{ select: typeof WAREHOUSE_SELECT }>;
type InventoryLevelRow = Prisma.InventoryLevelGetPayload<{ select: typeof INVENTORY_LEVEL_SELECT }>;

function toWarehouseDto(row: WarehouseRow): WarehouseDto {
  const addressObj =
    row.addressJson && typeof row.addressJson === "object" && !Array.isArray(row.addressJson)
      ? (row.addressJson as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    stateCode: row.stateCode,
    postalCode: row.postalCode,
    addressJson: addressObj,
    isDefault: row.isDefault,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toInventoryLevelDto(row: InventoryLevelRow): InventoryLevelDto {
  const available = row.onHandSellable - row.reserved;
  return {
    id: row.id,
    warehouseId: row.warehouseId,
    warehouseCode: row.warehouse.code,
    variantId: row.variantId,
    sku: row.variant.sku,
    productId: row.variant.productId,
    productTitle: row.variant.product.title,
    titleSuffix: row.variant.titleSuffix,
    onHandSellable: row.onHandSellable,
    reserved: row.reserved,
    available,
    damaged: row.damaged,
    lowStockThreshold: row.lowStockThreshold,
    isLowStock: available <= row.lowStockThreshold,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export async function listWarehouseDtos(prisma: PrismaClient): Promise<WarehouseDto[]> {
  const rows = await prisma.warehouse.findMany({
    select: WAREHOUSE_SELECT,
    orderBy: [{ isDefault: "desc" }, { code: "asc" }],
  });
  return rows.map(toWarehouseDto);
}

export async function listInventoryLevelsPage(
  prisma: PrismaClient,
  query: InventoryQuery,
): Promise<InventoryLevelsPage> {
  if (query.lowStockOnly) {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`(il.on_hand_sellable - il.reserved) <= il.low_stock_threshold`,
    ];
    if (query.warehouseId) {
      conditions.push(Prisma.sql`il.warehouse_id = ${query.warehouseId}::uuid`);
    }
    if (query.variantId) {
      conditions.push(Prisma.sql`il.variant_id = ${query.variantId}::uuid`);
    }
    if (query.productId) {
      conditions.push(Prisma.sql`pv.product_id = ${query.productId}::uuid`);
    }
    if (query.cursor) {
      conditions.push(Prisma.sql`il.id < ${query.cursor}::uuid`);
    }
    if (query.q) {
      const pattern = `%${escapeLikePattern(query.q)}%`;
      conditions.push(
        Prisma.sql`(pv.sku ILIKE ${pattern} ESCAPE '\\' OR pv.title_suffix ILIKE ${pattern} ESCAPE '\\' OR p.title ILIKE ${pattern} ESCAPE '\\')`,
      );
    }

    const idRows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT il.id
      FROM inventory_levels il
      JOIN product_variants pv ON pv.id = il.variant_id
      JOIN products p ON p.id = pv.product_id
      WHERE ${Prisma.join(conditions, " AND ")}
      ORDER BY il.id DESC
      LIMIT ${query.limit + 1}
    `;

    const hasMore = idRows.length > query.limit;
    const pageIds = (hasMore ? idRows.slice(0, query.limit) : idRows).map((r) => r.id);
    if (pageIds.length === 0) {
      return { items: [], nextCursor: null };
    }

    const rows = await prisma.inventoryLevel.findMany({
      where: { id: { in: pageIds } },
      select: INVENTORY_LEVEL_SELECT,
      orderBy: [{ id: "desc" }],
    });

    const nextCursor = hasMore ? (pageIds.at(-1) ?? null) : null;
    return {
      items: rows.map(toInventoryLevelDto),
      nextCursor,
    };
  }

  const where: Prisma.InventoryLevelWhereInput = {
    ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
    ...(query.variantId ? { variantId: query.variantId } : {}),
    ...(query.productId ? { variant: { productId: query.productId } } : {}),
    ...(query.q
      ? {
          variant: {
            ...(query.productId ? { productId: query.productId } : {}),
            OR: [
              { sku: { contains: query.q, mode: "insensitive" } },
              { titleSuffix: { contains: query.q, mode: "insensitive" } },
              { product: { title: { contains: query.q, mode: "insensitive" } } },
            ],
          },
        }
      : {}),
  };

  const rows = await prisma.inventoryLevel.findMany({
    where,
    select: INVENTORY_LEVEL_SELECT,
    orderBy: [{ id: "desc" }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  const nextCursor = hasMore ? (page.at(-1)?.id ?? null) : null;

  return {
    items: page.map(toInventoryLevelDto),
    nextCursor,
  };
}

export async function warehouseExistsTx(
  tx: Prisma.TransactionClient,
  warehouseId: string,
): Promise<boolean> {
  const row = await tx.warehouse.findUnique({
    where: { id: warehouseId },
    select: { id: true },
  });
  return row !== null;
}

export async function variantExistsTx(
  tx: Prisma.TransactionClient,
  variantId: string,
): Promise<boolean> {
  const row = await tx.productVariant.findUnique({
    where: { id: variantId },
    select: { id: true },
  });
  return row !== null;
}

export async function upsertInventoryLevelIfMissingTx(
  tx: Prisma.TransactionClient,
  input: { id: string; warehouseId: string; variantId: string },
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO inventory_levels (
      id, warehouse_id, variant_id, on_hand_sellable, reserved, damaged, low_stock_threshold, version, created_at, updated_at
    )
    VALUES (
      ${input.id}::uuid,
      ${input.warehouseId}::uuid,
      ${input.variantId}::uuid,
      0,
      0,
      0,
      5,
      1,
      now(),
      now()
    )
    ON CONFLICT (warehouse_id, variant_id) DO NOTHING
  `;
}

export async function lockInventoryLevelsTx(
  tx: Prisma.TransactionClient,
  warehouseId: string,
  variantIds: readonly string[],
): Promise<LockedInventoryLevelRow[]> {
  const sortedVariantIds = [...new Set(variantIds)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (sortedVariantIds.length === 0) {
    return [];
  }

  return tx.$queryRaw<LockedInventoryLevelRow[]>`
    SELECT
      id,
      warehouse_id AS "warehouseId",
      variant_id AS "variantId",
      on_hand_sellable AS "onHandSellable",
      reserved,
      damaged,
      low_stock_threshold AS "lowStockThreshold",
      version
    FROM inventory_levels
    WHERE warehouse_id = ${warehouseId}::uuid
      AND variant_id IN (${Prisma.join(sortedVariantIds.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY variant_id ASC
    FOR UPDATE
  `;
}

export function updateInventoryLevelTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: { onHandSellable?: number; damaged?: number },
): Promise<{
  id: string;
  onHandSellable: number;
  reserved: number;
  damaged: number;
  version: number;
}> {
  return tx.inventoryLevel.update({
    where: { id },
    data: {
      ...(data.onHandSellable !== undefined ? { onHandSellable: data.onHandSellable } : {}),
      ...(data.damaged !== undefined ? { damaged: data.damaged } : {}),
      version: { increment: 1 },
    },
    select: {
      id: true,
      onHandSellable: true,
      reserved: true,
      damaged: true,
      version: true,
    },
  });
}

export function createStockAdjustmentTx(
  tx: Prisma.TransactionClient,
  input: {
    id: string;
    inventoryLevelId: string;
    delta: number;
    bucket: "SELLABLE" | "DAMAGED";
    reasonCode: string;
    note: string | null;
    approvedByStaffId: string;
  },
): Promise<{ id: string; createdAt: Date }> {
  return tx.stockAdjustment.create({
    data: {
      id: input.id,
      inventoryLevelId: input.inventoryLevelId,
      delta: input.delta,
      bucket: input.bucket,
      reasonCode: input.reasonCode,
      note: input.note,
      approvedByStaffId: input.approvedByStaffId,
    },
    select: { id: true, createdAt: true },
  });
}

export function createInventoryMovementTx(
  tx: Prisma.TransactionClient,
  input: {
    id: string;
    inventoryLevelId: string;
    movementType: InventoryMovementType;
    quantityDelta: number;
    reservedDelta: number;
    damagedDelta: number;
    referenceType: string;
    referenceId: string;
    reason: string | null;
    actorStaffId: string;
  },
): Promise<{ id: string }> {
  return tx.inventoryMovement.create({
    data: {
      id: input.id,
      inventoryLevelId: input.inventoryLevelId,
      movementType: input.movementType,
      quantityDelta: input.quantityDelta,
      reservedDelta: input.reservedDelta,
      damagedDelta: input.damagedDelta,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      reason: input.reason,
      actorStaffId: input.actorStaffId,
    },
    select: { id: true },
  });
}

export async function inventoryLevelExists(
  prisma: PrismaClient,
  levelId: string,
): Promise<boolean> {
  const row = await prisma.inventoryLevel.findUnique({
    where: { id: levelId },
    select: { id: true },
  });
  return row !== null;
}

export async function listInventoryMovementsPage(
  prisma: PrismaClient,
  levelId: string,
  query: InventoryMovementsQuery,
): Promise<InventoryMovementsPage> {
  const rows = await prisma.inventoryMovement.findMany({
    where: { inventoryLevelId: levelId },
    select: {
      id: true,
      inventoryLevelId: true,
      movementType: true,
      quantityDelta: true,
      reservedDelta: true,
      damagedDelta: true,
      referenceType: true,
      referenceId: true,
      reason: true,
      actorStaffId: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  const nextCursor = hasMore ? (page.at(-1)?.id ?? null) : null;

  const items: InventoryMovementDto[] = page.map((row) => ({
    id: row.id,
    inventoryLevelId: row.inventoryLevelId,
    movementType: row.movementType,
    quantityDelta: row.quantityDelta,
    reservedDelta: row.reservedDelta,
    damagedDelta: row.damagedDelta,
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    reason: row.reason,
    actorStaffId: row.actorStaffId,
    createdAt: row.createdAt.toISOString(),
  }));

  return { items, nextCursor };
}
