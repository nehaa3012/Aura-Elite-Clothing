import { Router } from "express";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createCollectionsController } from "./collections.controller.js";

export function createCollectionsRouter(deps: StaffServiceDeps): Router {
  const router = Router();
  const controller = createCollectionsController(deps);

  router.get("/", controller.list);
  router.post("/", controller.create);
  router.patch("/:id", controller.update);

  return router;
}
