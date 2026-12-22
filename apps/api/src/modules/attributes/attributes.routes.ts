import { Router } from "express";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createAttributesController } from "./attributes.controller.js";

export function createAttributesRouter(deps: StaffServiceDeps): Router {
  const router = Router();
  const controller = createAttributesController(deps);

  router.get("/", controller.list);
  router.post("/", controller.create);
  router.patch("/:id", controller.update);
  router.post("/:id/values", controller.createValue);

  return router;
}
