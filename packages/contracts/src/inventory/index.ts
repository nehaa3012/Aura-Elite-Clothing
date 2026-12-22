import { z } from "zod";
import { booleanQuerySchema, isoDateTimeSchema, uuidSchema } from "../common/index.js";

export const inventoryMovementTypeSchema = z.enum([
  "RECEIVE",
  "RESERVE",
  "RELEASE",
  "COMMIT_SALE",
  "SHIP",
  "RETURN_RESTOCK",
  "RETURN_DAMAGED",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "RTO_RESTOCK",
]);

export type InventoryMovementType = z.infer<typeof inventoryMovementTypeSchema>;

export const inventoryReservationStatusSchema = z.enum([
  "ACTIVE",
  "COMMITTED",
  "RELEASED",
  "EXPIRED",
  "CONSUMED",
]);

export type InventoryReservationStatus = z.infer<typeof inventoryReservationStatusSchema>;

export const stockBucketSchema = z.enum(["SELLABLE", "DAMAGED"]);

export type StockBucket = z.infer<typeof stockBucketSchema>;

export const warehouseDtoSchema = z.strictObject({
  id: uuidSchema,
  code: z.string(),
  name: z.string(),
  stateCode: z.string().length(2),
  postalCode: z.string().length(6),
  addressJson: z.record(z.string(), z.unknown()),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type WarehouseDto = z.infer<typeof warehouseDtoSchema>;

export const warehousesResponseSchema = z.strictObject({
  items: z.array(warehouseDtoSchema),
});

export const inventoryQuerySchema = z.strictObject({
  cursor: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  warehouseId: uuidSchema.optional(),
  variantId: uuidSchema.optional(),
  productId: uuidSchema.optional(),
  lowStockOnly: booleanQuerySchema.optional(),
  q: z.string().trim().min(1).max(120).optional(),
});

export type InventoryQuery = z.infer<typeof inventoryQuerySchema>;

export const inventoryLevelDtoSchema = z.strictObject({
  id: uuidSchema,
  warehouseId: uuidSchema,
  warehouseCode: z.string(),
  variantId: uuidSchema,
  sku: z.string(),
  productId: uuidSchema,
  productTitle: z.string(),
  titleSuffix: z.string(),
  onHandSellable: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
  damaged: z.number().int().nonnegative(),
  lowStockThreshold: z.number().int().nonnegative(),
  isLowStock: z.boolean(),
  version: z.number().int().positive(),
  updatedAt: isoDateTimeSchema,
});

export type InventoryLevelDto = z.infer<typeof inventoryLevelDtoSchema>;

export const inventoryLevelsPageSchema = z.strictObject({
  items: z.array(inventoryLevelDtoSchema),
  nextCursor: uuidSchema.nullable(),
});

export type InventoryLevelsPage = z.infer<typeof inventoryLevelsPageSchema>;

export const createStockAdjustmentBodySchema = z.strictObject({
  warehouseId: uuidSchema,
  variantId: uuidSchema,
  delta: z
    .number()
    .int()
    .min(-2_147_483_647)
    .max(2_147_483_647)
    .refine((value) => value !== 0, {
      message: "Adjustment delta must be non-zero.",
    }),
  bucket: stockBucketSchema,
  reasonCode: z.string().trim().min(2).max(50),
  note: z.string().trim().min(1).max(500).nullable().optional(),
});

export type CreateStockAdjustmentBody = z.infer<typeof createStockAdjustmentBodySchema>;

export const stockAdjustmentDtoSchema = z.strictObject({
  id: uuidSchema,
  inventoryLevelId: uuidSchema,
  warehouseId: uuidSchema,
  variantId: uuidSchema,
  delta: z.number().int(),
  bucket: stockBucketSchema,
  reasonCode: z.string(),
  note: z.string().nullable(),
  approvedByStaffId: uuidSchema,
  onHandSellable: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
  damaged: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  movementId: uuidSchema,
  createdAt: isoDateTimeSchema,
});

export type StockAdjustmentDto = z.infer<typeof stockAdjustmentDtoSchema>;

export const inventoryLevelIdParamsSchema = z.strictObject({
  levelId: uuidSchema,
});

export const inventoryMovementsQuerySchema = z.strictObject({
  cursor: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type InventoryMovementsQuery = z.infer<typeof inventoryMovementsQuerySchema>;

export const inventoryMovementDtoSchema = z.strictObject({
  id: uuidSchema,
  inventoryLevelId: uuidSchema,
  movementType: inventoryMovementTypeSchema,
  quantityDelta: z.number().int(),
  reservedDelta: z.number().int(),
  damagedDelta: z.number().int(),
  referenceType: z.string(),
  referenceId: uuidSchema,
  reason: z.string().nullable(),
  actorStaffId: uuidSchema.nullable(),
  createdAt: isoDateTimeSchema,
});

export type InventoryMovementDto = z.infer<typeof inventoryMovementDtoSchema>;

export const inventoryMovementsPageSchema = z.strictObject({
  items: z.array(inventoryMovementDtoSchema),
  nextCursor: uuidSchema.nullable(),
});

export type InventoryMovementsPage = z.infer<typeof inventoryMovementsPageSchema>;
