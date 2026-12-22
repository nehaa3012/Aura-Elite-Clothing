import type {
  CreateStockAdjustmentBody,
  InventoryLevelsPage,
  InventoryMovementsPage,
  InventoryMovementsQuery,
  InventoryQuery,
  StockAdjustmentDto,
  WarehouseDto,
} from "@aura/contracts";
import { generateUuidV7 } from "@aura/utils";
import { AppError } from "../../errors/app-error.js";
import type { AdminAuditContext } from "../admin/admin-helpers.js";
import { recordAudit } from "../audit/audit.service.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  createInventoryMovementTx,
  createStockAdjustmentTx,
  inventoryLevelExists,
  listInventoryLevelsPage,
  listInventoryMovementsPage,
  listWarehouseDtos,
  lockInventoryLevelsTx,
  updateInventoryLevelTx,
  upsertInventoryLevelIfMissingTx,
  variantExistsTx,
  warehouseExistsTx,
} from "./inventory.repository.js";

export async function listWarehouses(deps: StaffServiceDeps): Promise<WarehouseDto[]> {
  return listWarehouseDtos(deps.prisma);
}

export async function listInventoryLevels(
  deps: StaffServiceDeps,
  query: InventoryQuery,
): Promise<InventoryLevelsPage> {
  return listInventoryLevelsPage(deps.prisma, query);
}

export async function adjustStock(
  deps: StaffServiceDeps,
  body: CreateStockAdjustmentBody,
  audit: AdminAuditContext,
): Promise<StockAdjustmentDto> {
  return deps.prisma.$transaction(async (tx) => {
    const [whExists, varExists] = await Promise.all([
      warehouseExistsTx(tx, body.warehouseId),
      variantExistsTx(tx, body.variantId),
    ]);

    if (!whExists) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Warehouse not found.",
      });
    }

    if (!varExists) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Variant not found.",
      });
    }

    // Defensive upsert guarantees a lockable row even for newly created variants/warehouses.
    await upsertInventoryLevelIfMissingTx(tx, {
      id: generateUuidV7(),
      warehouseId: body.warehouseId,
      variantId: body.variantId,
    });

    const lockedRows = await lockInventoryLevelsTx(tx, body.warehouseId, [body.variantId]);
    const level = lockedRows[0];
    if (!level) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Inventory level not found.",
      });
    }

    const MAX_INT4 = 2_147_483_647;
    const updateData: { onHandSellable?: number; damaged?: number } = {};
    if (body.bucket === "SELLABLE") {
      const nextOnHand = level.onHandSellable + body.delta;
      if (nextOnHand > MAX_INT4) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: `Sellable stock cannot exceed ${MAX_INT4}.`,
        });
      }
      if (nextOnHand < 0 || nextOnHand < level.reserved) {
        throw new AppError({
          statusCode: 409,
          code: "INSUFFICIENT_STOCK",
          message: "Insufficient sellable stock to apply adjustment.",
          details: [
            {
              variantId: body.variantId,
              warehouseId: body.warehouseId,
              onHandSellable: level.onHandSellable,
              reserved: level.reserved,
              delta: body.delta,
            },
          ],
        });
      }
      updateData.onHandSellable = nextOnHand;
    } else {
      const nextDamaged = level.damaged + body.delta;
      if (nextDamaged > MAX_INT4) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: `Damaged stock cannot exceed ${MAX_INT4}.`,
        });
      }
      if (nextDamaged < 0) {
        throw new AppError({
          statusCode: 409,
          code: "INSUFFICIENT_STOCK",
          message: "Insufficient damaged stock to apply adjustment.",
          details: [
            {
              variantId: body.variantId,
              warehouseId: body.warehouseId,
              damaged: level.damaged,
              delta: body.delta,
            },
          ],
        });
      }
      updateData.damaged = nextDamaged;
    }

    const updatedLevel = await updateInventoryLevelTx(tx, level.id, updateData);
    const note = body.note ?? null;
    const adjustment = await createStockAdjustmentTx(tx, {
      id: generateUuidV7(),
      inventoryLevelId: level.id,
      delta: body.delta,
      bucket: body.bucket,
      reasonCode: body.reasonCode,
      note,
      approvedByStaffId: audit.actorStaffId,
    });

    const movement = await createInventoryMovementTx(tx, {
      id: generateUuidV7(),
      inventoryLevelId: level.id,
      movementType: body.delta > 0 ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
      quantityDelta: body.bucket === "SELLABLE" ? body.delta : 0,
      reservedDelta: 0,
      damagedDelta: body.bucket === "DAMAGED" ? body.delta : 0,
      referenceType: "STOCK_ADJUSTMENT",
      referenceId: adjustment.id,
      reason: note ? `${body.reasonCode}: ${note}` : body.reasonCode,
      actorStaffId: audit.actorStaffId,
    });

    await recordAudit(tx, {
      actorStaffId: audit.actorStaffId,
      action: "inventory.adjusted",
      entityType: "inventory_level",
      entityId: level.id,
      before: {
        onHandSellable: level.onHandSellable,
        reserved: level.reserved,
        damaged: level.damaged,
        version: level.version,
      },
      after: {
        onHandSellable: updatedLevel.onHandSellable,
        reserved: updatedLevel.reserved,
        damaged: updatedLevel.damaged,
        version: updatedLevel.version,
        adjustmentId: adjustment.id,
        movementId: movement.id,
        bucket: body.bucket,
        delta: body.delta,
      },
      ipHash: audit.ipHash,
      requestId: audit.requestId,
    });

    return {
      id: adjustment.id,
      inventoryLevelId: level.id,
      warehouseId: body.warehouseId,
      variantId: body.variantId,
      delta: body.delta,
      bucket: body.bucket,
      reasonCode: body.reasonCode,
      note,
      approvedByStaffId: audit.actorStaffId,
      onHandSellable: updatedLevel.onHandSellable,
      reserved: updatedLevel.reserved,
      available: updatedLevel.onHandSellable - updatedLevel.reserved,
      damaged: updatedLevel.damaged,
      version: updatedLevel.version,
      movementId: movement.id,
      createdAt: adjustment.createdAt.toISOString(),
    };
  });
}

export async function listInventoryMovements(
  deps: StaffServiceDeps,
  levelId: string,
  query: InventoryMovementsQuery,
): Promise<InventoryMovementsPage> {
  const exists = await inventoryLevelExists(deps.prisma, levelId);
  if (!exists) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Inventory level not found.",
    });
  }
  return listInventoryMovementsPage(deps.prisma, levelId, query);
}
