import { Router } from "express";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createSizeGuidesController } from "./size-guides.controller.js";

export function createSizeGuidesRouter(deps: StaffServiceDeps): Router {
  const router = Router();
  const controller = createSizeGuidesController(deps);

  router.get("/", controller.list);
  router.post("/", controller.create);
  router.patch("/:id", controller.update);

  return router;
}
