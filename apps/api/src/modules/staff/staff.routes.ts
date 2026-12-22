import { Router } from "express";
import { requireRecentMfa } from "../../middleware/require-staff.js";
import type { StaffServiceDeps } from "./staff-account.service.js";
import { createStaffController } from "./staff.controller.js";

export function createStaffRouter(deps: StaffServiceDeps): Router {
  const router = Router();
  const controller = createStaffController(deps);

  router.get("/", controller.list);
  router.post("/", requireRecentMfa(), controller.create);
  router.patch("/:id", requireRecentMfa(), controller.update);
  router.post("/:id/reset-mfa", requireRecentMfa(), controller.resetMfa);

  return router;
}
