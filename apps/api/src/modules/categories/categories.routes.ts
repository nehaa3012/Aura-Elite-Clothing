import { Router } from "express";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createCategoriesController } from "./categories.controller.js";

export function createCategoriesRouter(deps: StaffServiceDeps): Router {
  const router = Router();
  const controller = createCategoriesController(deps);

  router.get("/", controller.list);
  router.post("/", controller.create);
  router.patch("/:id", controller.update);

  return router;
}
