import type { RequestHandler } from "express";
import {
  createStockAdjustmentBodySchema,
  inventoryLevelIdParamsSchema,
  inventoryMovementsQuerySchema,
  inventoryQuerySchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  adjustStock,
  listInventoryLevels,
  listInventoryMovements,
  listWarehouses,
} from "./inventory.service.js";

export function createInventoryController(deps: StaffServiceDeps): {
  warehouses: RequestHandler;
  listLevels: RequestHandler;
  createAdjustment: RequestHandler;
  listMovements: RequestHandler;
} {
  return {
    warehouses: async (_req, res) => {
      const items = await listWarehouses(deps);
      res.json({ items });
    },

    listLevels: async (req, res) => {
      const query = inventoryQuerySchema.parse(req.query);
      const page = await listInventoryLevels(deps, query);
      res.json(page);
    },

    createAdjustment: async (req, res) => {
      const body = createStockAdjustmentBodySchema.parse(req.body);
      const result = await adjustStock(deps, body, getAdminAuditContext(deps, req, res));
      res.status(200).json(result);
    },

    listMovements: async (req, res) => {
      const { levelId } = inventoryLevelIdParamsSchema.parse(req.params);
      const query = inventoryMovementsQuerySchema.parse(req.query);
      const page = await listInventoryMovements(deps, levelId, query);
      res.json(page);
    },
  };
}
