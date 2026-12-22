import { Router } from "express";
import { requireRecentMfa } from "../../middleware/require-staff.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createInventoryController } from "./inventory.controller.js";

export function createInventoryRouter(deps: StaffServiceDeps): Router {
  const router = Router();
  const controller = createInventoryController(deps);

  router.get("/warehouses", controller.warehouses);
  router.get("/", controller.listLevels);
  router.post("/adjustments", requireRecentMfa(), controller.createAdjustment);
  router.get("/:levelId/movements", controller.listMovements);

  return router;
}
