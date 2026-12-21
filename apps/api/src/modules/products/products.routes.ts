import { Router } from "express";
import { requireRecentMfa } from "../../middleware/require-staff.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createProductsController } from "./products.controller.js";

export function createProductsRouter(deps: StaffServiceDeps): Router {
  const router = Router();
  const controller = createProductsController(deps);

  router.get("/", controller.list);
  router.post("/", controller.create);
  router.get("/:id", controller.getById);
  router.patch("/:id", controller.update);
  router.post("/:id/variants/generate", controller.generateVariants);
  router.post("/:id/publish", requireRecentMfa(), controller.publish);
  router.post("/:id/unpublish", requireRecentMfa(), controller.unpublish);
  router.post("/:id/archive", requireRecentMfa(), controller.archive);

  return router;
}

export function createVariantsRouter(deps: StaffServiceDeps): Router {
  const router = Router();
  const controller = createProductsController(deps);

  router.patch("/:variantId", controller.updateVariant);

  return router;
}
